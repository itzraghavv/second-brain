-- Opening a save, with the search that led to it, and the tags to filter a search by.

-- Counts an opening and returns where to go. No rows if the save isn't this user's.
-- With a search, it also notes the click. The rank comes from the logged results, so the
-- caller can't get it wrong. A later click on the same search replaces the earlier one.
create function public.open_item(
  p_user_id   uuid,
  p_item_id   uuid,
  p_search_id uuid default null
)
returns table (url text, source public.source_type)
language sql security invoker set search_path = '' as $$
  with opened as (
    update public.items i
       set open_count = i.open_count + 1,
           last_opened_at = now()
     where i.id = p_item_id and i.user_id = p_user_id
    returning i.id, i.url, i.source
  ),
  clicked as (
    update public.search_log s
       set clicked_item_id = opened.id,
           clicked_rank = array_position(s.result_item_ids, opened.id)
      from opened
     where s.id = p_search_id and s.user_id = p_user_id
       and opened.id = any (s.result_item_ids)
  )
  select opened.url, opened.source from opened;
$$;

-- A user's tags, most used first.
create function public.list_tags(p_user_id uuid, p_limit int default 500)
returns table (tag text, saves int)
language sql stable security invoker set search_path = '' as $$
  select t.tag, count(*)::int
    from public.items i
   cross join unnest(i.tags) as t (tag)
   where i.user_id = p_user_id
   group by t.tag
   order by count(*) desc, t.tag
   limit p_limit;
$$;

revoke execute on function
  public.open_item(uuid, uuid, uuid),
  public.list_tags(uuid, int)
from public, anon, authenticated, service_role;

grant execute on function
  public.open_item(uuid, uuid, uuid),
  public.list_tags(uuid, int)
to authenticated, service_role;
