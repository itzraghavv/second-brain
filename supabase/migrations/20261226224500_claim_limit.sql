-- claim_items could lease more saves than p_limit. Postgres may run a subquery once per row
-- of the outer table, and with SKIP LOCKED each run finds the next save. The worker only
-- handled the one it asked for, and the others stayed locked until their lease ended.
-- A materialized CTE runs once, whatever the query plan.
create or replace function public.claim_items(
  p_limit int default 4,
  p_lock_seconds int default 120,
  p_max_attempts int default 5,
  p_item_id uuid default null
)
returns setof public.items
language sql set search_path = '' as $$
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

  with due as materialized (
    select c.id from public.items c
     where ((c.status = 'queued' and c.next_attempt_at <= now())
            or (c.status = 'processing' and c.locked_until < now()
                and c.attempts < p_max_attempts))
       and (p_item_id is null or c.id = p_item_id)
     order by c.next_attempt_at
     limit p_limit
     for update skip locked
  )
  update public.items i
     set status = 'processing',
         attempts = i.attempts + 1,
         claim_id = gen_random_uuid(),
         locked_until = now() + make_interval(secs => p_lock_seconds)
    from due
   where i.id = due.id
  returning i.*;
$$;
