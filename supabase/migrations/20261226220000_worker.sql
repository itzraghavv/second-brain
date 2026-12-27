-- What the background worker needs beyond claiming and storing chunks: giving up on items
-- that keep killing it, storing pages, and a schedule.

-- ============ Claims ============
-- New: an item whose worker died on its last attempt fails here, because that worker never
-- got to say so. And p_item_id claims one save, ahead of the queue.
drop function public.claim_items(int, int);

create function public.claim_items(
  p_limit        int default 4,
  p_lock_seconds int default 120,
  p_max_attempts int default 5,
  p_item_id      uuid default null
)
returns setof public.items
language sql security invoker set search_path = '' as $$
  update public.items i
     set status = 'failed',
         claim_id = null,
         locked_until = null,
         error = 'Processing this save stopped unexpectedly too many times.'
   where i.id in (
     select c.id from public.items c
      where c.status = 'processing' and c.locked_until < now()
        and c.attempts >= p_max_attempts
        for update skip locked);

  update public.items i
     set status = 'processing',
         attempts = i.attempts + 1,
         claim_id = gen_random_uuid(),
         locked_until = now() + make_interval(secs => p_lock_seconds)
   where i.id in (
     select c.id from public.items c
      where ((c.status = 'queued' and c.next_attempt_at <= now())
             or (c.status = 'processing' and c.locked_until < now()
                 and c.attempts < p_max_attempts))
        and (p_item_id is null or c.id = p_item_id)
      order by c.next_attempt_at
      limit p_limit
      for update skip locked)
  returning i.*;
$$;

-- ============ Storing a page ============
-- Keeps what was read from a page, so that a later attempt doesn't fetch it again, and
-- gives the save the page's real address. If another save already has that address, this
-- one is added to it and deleted.
-- Returns 'stored', 'merged', or 'stale' if the claim is no longer the current one.
create function public.store_page(
  p_item_id       uuid,
  p_claim_id      uuid,
  p_canonical_url text,
  p_text          text,
  p_title         text default null,
  p_author        text default null,
  p_site          text default null
)
returns text
language plpgsql security invoker set search_path = '' as $$
declare
  v_item  public.items;
  v_other public.items;
begin
  select * into v_item from public.items
   where id = p_item_id and claim_id = p_claim_id
     for update;
  if not found then
    return 'stale';
  end if;

  select * into v_other from public.items
   where user_id = v_item.user_id and canonical_url = p_canonical_url and id <> p_item_id
     for update;
  if found then
    perform public.save_item(
      p_user_id => v_item.user_id, p_source => v_item.source, p_url => v_item.url,
      p_canonical_url => p_canonical_url, p_title => v_item.title,
      p_captured_text => v_item.captured_text, p_selection => v_item.selection_text,
      p_note => v_item.note, p_tags => v_item.tags);
    -- The address stays on record, in case the two pages were different after all.
    update public.items
       set metadata = jsonb_set(metadata, '{merged_urls}',
             coalesce(metadata->'merged_urls', '[]'::jsonb) || to_jsonb(v_item.url)),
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
         site = coalesce(p_site, site)
   where id = p_item_id;
  return 'stored';
end $$;

-- ============ Finishing ============
-- Stores the chunks and marks the item ready. Without chunks, it keeps the ones it has:
-- p_content_hash says that they are still right. p_error is a remark on a ready item, such
-- as that its page couldn't be read.
-- Returns false and changes nothing if the claim is no longer the current one.
create function public.finish_item(
  p_item_id      uuid,
  p_claim_id     uuid,
  p_content_hash text,
  p_truncated    boolean,
  p_model        text,
  p_chunks       jsonb default null,
  p_error        text default null
)
returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  update public.items
     set content_hash = p_content_hash,
         metadata = case when p_truncated then metadata || '{"truncated": true}'::jsonb
                         else metadata - 'truncated' end
   where id = p_item_id and claim_id = p_claim_id;
  if not found then
    return false;
  end if;

  if p_chunks is not null then
    perform public.replace_chunks(p_item_id, p_claim_id, p_chunks, p_model);
  end if;
  -- As in replace_chunks: an item that was saved again meanwhile stays queued.
  update public.items
     set status = case when status = 'processing' then 'ready'::public.item_status
                       else status end,
         error = case when status = 'queued' then null else p_error end,
         claim_id = null,
         locked_until = null
   where id = p_item_id;
  return true;
end $$;

revoke execute on function public.claim_items, public.store_page, public.finish_item
  from public, anon, authenticated, service_role;
grant execute on function public.claim_items, public.store_page, public.finish_item
  to service_role;

-- ============ Schedule ============
-- Calls the worker route while there is work. The address and secret come from the vault,
-- so each project has its own; until they are added there, this does nothing.
create function public.wake_worker() returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_url    text;
  v_secret text;
begin
  if not exists (
    select from public.items
     where (status = 'queued' and next_attempt_at <= now())
        or (status = 'processing' and locked_until < now())
  ) then
    return;
  end if;

  select decrypted_secret into v_url
    from vault.decrypted_secrets where name = 'worker_url';
  select decrypted_secret into v_secret
    from vault.decrypted_secrets where name = 'worker_secret';
  if v_url is null or v_secret is null then
    return;
  end if;

  -- Doesn't wait for the answer: the worker takes minutes, and carries on without us.
  perform net.http_post(
    url := v_url,
    headers := jsonb_build_object('content-type', 'application/json',
                                  'x-worker-secret', v_secret),
    timeout_milliseconds := 5000);
end $$;

-- Only the schedule runs it, as the owner.
revoke execute on function public.wake_worker()
  from public, anon, authenticated, service_role;

select cron.schedule('wake-worker', '* * * * *', 'select public.wake_worker()');
