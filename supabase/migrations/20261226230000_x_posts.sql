-- Posts from X: who wrote them, and whether their text came from the browser.

-- ============ Saving ============
-- New: p_author, and a longer capture of an X post replaces a shorter one.
drop function public.save_item(
  uuid, public.source_type, text, text, text, text, text, text, text[]);

create function public.save_item(
  p_user_id       uuid,
  p_source        public.source_type,
  p_url           text default null,
  p_canonical_url text default null,
  p_title         text default null,
  p_captured_text text default null,
  p_selection     text default null,
  p_note          text default null,
  p_tags          text[] default '{}',
  p_author        text default null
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
      (user_id, source, url, canonical_url, title, captured_text, selection_text, note, tags,
       author)
    values
      (p_user_id, p_source, p_url, p_canonical_url, p_title, p_captured_text, p_selection,
       p_note, p_tags, p_author)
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
  -- Keep the first capture, unless there was none or it couldn't be processed. X cuts long
  -- posts in the timeline, so there a longer capture is the better one.
  v_captured := case
    when v_old.captured_text is null or v_old.status = 'failed'
         or (p_source = 'x' and length(p_captured_text) > length(v_old.captured_text))
      then coalesce(p_captured_text, v_old.captured_text)
    else v_old.captured_text
  end;

  update public.items i
     set title = v_title,
         author = coalesce(v_old.author, p_author),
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

revoke execute on function public.save_item from public, anon, authenticated, service_role;
grant execute on function public.save_item to authenticated, service_role;

-- ============ Degraded captures ============
-- Without text from the browser, the worker only gets X's public embed, which cuts long
-- posts and leaves out quoted ones. metadata.capture says so. A trigger, because saves,
-- imports and merges all write items.
create function public.mark_degraded_capture() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.source = 'x' and new.captured_text is null then
    new.metadata = new.metadata || '{"capture": "degraded"}'::jsonb;
  else
    new.metadata = new.metadata - 'capture';
  end if;
  return new;
end $$;

create trigger items_mark_degraded_capture
  before insert or update of captured_text on public.items
  for each row execute function public.mark_degraded_capture();

update public.items set captured_text = captured_text where source = 'x';
