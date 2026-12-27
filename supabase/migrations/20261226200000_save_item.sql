-- Saving, with duplicate detection. One function so that two saves of the same page at the
-- same moment can't both insert, or lose one of the notes.

alter table public.items
  add constraint items_note_required check (source <> 'note' or note is not null);

-- Adds a paragraph to a text, unless exactly that paragraph is already there.
create function public.append_paragraph(p_text text, p_addition text) returns text
language sql immutable security invoker set search_path = '' as $$
  select case
    when p_addition is null then p_text
    when p_text is null then p_addition
    when position(E'\n\n' || p_addition || E'\n\n' in E'\n\n' || p_text || E'\n\n') > 0
      then p_text
    else p_text || E'\n\n' || p_addition
  end;
$$;

-- Runs as the caller: row-level security stops a signed-in user from passing someone
-- else's p_user_id, and the service role relies on the caller to pass the right one.
create function public.save_item(
  p_user_id       uuid,
  p_source        public.source_type,
  p_url           text default null,
  p_canonical_url text default null,
  p_title         text default null,
  p_captured_text text default null,
  p_selection     text default null,
  p_note          text default null,
  p_tags          text[] default '{}'
)
returns table (item_id uuid, duplicate boolean)
language plpgsql security invoker set search_path = '' as $$
declare
  v_id        uuid;
  v_old       public.items;
  v_title     text;
  v_note      text;
  v_selection text;
  v_captured  text;
begin
  -- Loops only if the existing save is deleted between the insert and the select.
  loop
    insert into public.items
      (user_id, source, url, canonical_url, title, captured_text, selection_text, note, tags)
    values
      (p_user_id, p_source, p_url, p_canonical_url, p_title, p_captured_text, p_selection,
       p_note, p_tags)
    on conflict (user_id, canonical_url) do nothing
    returning id into v_id;

    if found then
      return query select v_id, false;
      return;
    end if;

    select * into v_old from public.items i
     where i.user_id = p_user_id and i.canonical_url = p_canonical_url
       for update;
    exit when found;
  end loop;

  v_title := coalesce(v_old.title, p_title);
  v_note := public.append_paragraph(v_old.note, p_note);
  v_selection := public.append_paragraph(v_old.selection_text, p_selection);
  -- Keep the first capture, unless there was none or it couldn't be processed.
  v_captured := case
    when v_old.captured_text is null or v_old.status = 'failed'
      then coalesce(p_captured_text, v_old.captured_text)
    else v_old.captured_text
  end;

  update public.items i
     set title = v_title,
         note = v_note,
         selection_text = v_selection,
         captured_text = v_captured,
         tags = v_old.tags || array(
           select t from unnest(p_tags) with ordinality as n (t, position)
            where t <> all (v_old.tags) order by n.position)
   where i.id = v_old.id;

  -- Process it again if there is new text to search. Tags are used as they are.
  if (v_title, v_note, v_selection, v_captured) is distinct from
     (v_old.title, v_old.note, v_old.selection_text, v_old.captured_text) then
    update public.items i
       set status = 'queued', attempts = 0, next_attempt_at = now(),
           locked_until = null, error = null
     where i.id = v_old.id;
  end if;

  return query select v_old.id, true;
end $$;

revoke execute on function public.append_paragraph, public.save_item
  from public, anon, authenticated, service_role;
grant execute on function public.append_paragraph, public.save_item
  to authenticated, service_role;
