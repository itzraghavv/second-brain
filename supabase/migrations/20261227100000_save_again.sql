-- Saving a page again: finds the earlier save by any address that led to it, and replaces a
-- capture that was too short to use. And videos remember that their transcript is missing.

-- ============ Addresses ============
-- metadata.aliases holds the canonical addresses that a save had before the worker found the
-- page's real one, so that saving one of them again finds the save.
create function public.add_aliases(p_metadata jsonb, p_canonical_url text, p_urls text[])
returns jsonb
language sql immutable security invoker set search_path = '' as $$
  select case
    when count(*) = 0 then p_metadata - 'aliases'
    else p_metadata || jsonb_build_object('aliases', jsonb_agg(url order by url))
  end
  from (
    select jsonb_array_elements_text(p_metadata->'aliases') as url
    union
    select unnest(p_urls)
  ) as known
  where url <> p_canonical_url;
$$;

-- ============ Saving ============
-- New: matches aliases, and replaces a capture that is too short to use.
create or replace function public.save_item(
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
  -- Loops only if another save of the page appears between the select and the insert.
  loop
    -- The page's own address goes before one that only led to it.
    select * into v_old from public.items i
     where i.user_id = p_user_id
       and (i.canonical_url = p_canonical_url or i.metadata->'aliases' ? p_canonical_url)
     order by (i.canonical_url = p_canonical_url) desc
     limit 1
       for update;
    exit when found;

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
  end loop;

  v_title := coalesce(v_old.title, p_title);
  v_note := public.append_paragraph(v_old.note, p_note);
  v_selection := public.append_paragraph(v_old.selection_text, p_selection);
  -- Keep the first capture, unless there was none or it couldn't be processed. A longer one is
  -- better if the first is too short for the worker (MIN_CAPTURED in extract.ts), and on X,
  -- which cuts long posts in the timeline.
  v_captured := case
    when v_old.captured_text is null or v_old.status = 'failed'
         or (length(p_captured_text) > length(v_old.captured_text)
             and (p_source = 'x' or length(v_old.captured_text) <= 200))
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

-- ============ Storing a page ============
-- New: keeps the address it replaces as an alias, and p_transcript_missing, which sets
-- metadata.transcript to 'missing' so that a later attempt asks YouTube again.
-- Returns 'stored', 'merged', or 'stale' if the claim is no longer the current one.
drop function public.store_page(uuid, uuid, text, text, text, text, text);

create function public.store_page(
  p_item_id       uuid,
  p_claim_id      uuid,
  p_canonical_url text,
  p_text          text,
  p_title         text default null,
  p_author        text default null,
  p_site          text default null,
  p_transcript_missing boolean default false
)
returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_item  public.items;
  v_other public.items;
  v_aliases text[];
begin
  select * into v_item from public.items
   where id = p_item_id and claim_id = p_claim_id
     for update;
  if not found then
    return 'stale';
  end if;
  v_aliases := array(select jsonb_array_elements_text(v_item.metadata->'aliases'))
               || v_item.canonical_url;

  select * into v_other from public.items
   where user_id = v_item.user_id and id <> p_item_id
     and (canonical_url = p_canonical_url or metadata->'aliases' ? p_canonical_url)
   order by (canonical_url = p_canonical_url) desc
   limit 1
     for update;
  if found then
    perform public.save_item(
      p_user_id => v_item.user_id, p_source => v_item.source, p_url => v_item.url,
      p_canonical_url => v_other.canonical_url, p_title => v_item.title,
      p_captured_text => v_item.captured_text, p_selection => v_item.selection_text,
      p_note => v_item.note, p_tags => v_item.tags);
    -- The address stays on record, in case the two pages were different after all.
    update public.items
       set metadata = public.add_aliases(
             jsonb_set(metadata, '{merged_urls}',
               coalesce(metadata->'merged_urls', '[]'::jsonb) || to_jsonb(v_item.url)),
             canonical_url, v_aliases),
           saved_at = least(saved_at, v_item.saved_at)
     where id = v_other.id;
    -- This page could be read, so an earlier failure of the same page is worth another try.
    update public.items
       set status = 'queued', attempts = 0, next_attempt_at = now(), error = null
     where id = v_other.id and status = 'failed';
    delete from public.items where id = p_item_id;
    return 'merged';
  end if;

  update public.items
     set canonical_url = p_canonical_url,
         content_text = p_text,
         title = coalesce(title, p_title),
         author = coalesce(p_author, author),
         site = coalesce(p_site, site),
         metadata = public.add_aliases(
           case when p_transcript_missing then metadata || '{"transcript": "missing"}'::jsonb
                else metadata - 'transcript' end,
           p_canonical_url, v_aliases)
   where id = p_item_id;
  return 'stored';
end $$;

revoke execute on function public.add_aliases, public.store_page
  from public, anon, authenticated, service_role;
grant execute on function public.add_aliases, public.store_page to service_role;
