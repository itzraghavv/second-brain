-- Ties a worker's result to the claim it was given, and closes two smaller gaps.

-- ============ Claims ============
-- Every claim gets a new id. `attempts` can't do this job: saving a page again resets it,
-- so two different claims could carry the same number.
alter table public.items add column claim_id uuid;

create or replace function public.claim_items(p_limit int default 4, p_lock_seconds int default 120)
returns setof public.items
language sql security invoker set search_path = '' as $$
  update public.items i
     set status = 'processing',
         attempts = i.attempts + 1,
         claim_id = gen_random_uuid(),
         locked_until = now() + make_interval(secs => p_lock_seconds)
   where i.id in (
     select c.id from public.items c
      where (c.status = 'queued' and c.next_attempt_at <= now())
         or (c.status = 'processing' and c.locked_until < now())
      order by c.next_attempt_at
      limit p_limit
      for update skip locked)
  returning i.*;
$$;

-- Replace an item's chunks, refresh its embedding and finish the job, all or nothing.
-- Returns false and changes nothing if the claim is no longer the current one: the item
-- was claimed again, already finished or deleted. A new row that reuses a deleted item's
-- id has no claim, so it can't receive the old item's text.
drop function public.replace_chunks(uuid, jsonb, text);

create function public.replace_chunks(
  p_item_id uuid, p_claim_id uuid, p_chunks jsonb, p_model text
)
returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid;
begin
  select user_id into v_user from public.items
   where id = p_item_id and claim_id = p_claim_id
     for update;
  if not found then
    return false;
  end if;

  delete from public.chunks where item_id = p_item_id;

  insert into public.chunks (item_id, user_id, position, heading, context, text,
                             token_count, metadata, embedding, embedding_model)
  select p_item_id, v_user, (c->>'position')::int, c->>'heading', c->>'context', c->>'text',
         (c->>'token_count')::int, coalesce(c->'metadata', '{}'::jsonb),
         (c->>'embedding')::extensions.vector, p_model
    from jsonb_array_elements(p_chunks) c;

  update public.items
     set embedding = (select extensions.avg(embedding) from public.chunks
                       where item_id = p_item_id),
         -- Saving the page again puts it back to 'queued' while a worker may still be
         -- busy with the old text. Leave it queued then, so the new text is processed.
         status = case when status = 'processing' then 'ready'::public.item_status
                       else status end,
         error = null,
         claim_id = null,
         locked_until = null
   where id = p_item_id;

  return true;
end $$;

revoke execute on function public.replace_chunks(uuid, uuid, jsonb, text)
  from public, anon, authenticated, service_role;
grant execute on function public.replace_chunks(uuid, uuid, jsonb, text) to service_role;

-- ============ Related items ============
-- Without an embedding of its own, an item has nothing to compare, so return no rows
-- instead of arbitrary ones.
create or replace function public.related_items(p_item_id uuid, p_limit int default 5)
returns table (item_id uuid, title text, url text, source public.source_type, similarity float8)
language sql stable security invoker set search_path = public, extensions as $$
  select i.id, i.title, i.url, i.source,
         1 - (i.embedding <=> (select embedding from public.items where id = p_item_id))
  from public.items i
  where i.id <> p_item_id
    and i.embedding is not null
    and i.user_id = (select user_id from public.items
                      where id = p_item_id and embedding is not null)
  order by i.embedding <=> (select embedding from public.items where id = p_item_id)
  limit p_limit;
$$;

-- ============ Revoked tokens stay revoked ============
create function public.keep_token_revoked() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.revoked_at = old.revoked_at;
  return new;
end $$;

revoke execute on function public.keep_token_revoked()
  from public, anon, authenticated, service_role;

create trigger api_tokens_keep_revoked before update on public.api_tokens
  for each row when (old.revoked_at is not null)
  execute function public.keep_token_revoked();
