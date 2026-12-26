-- First schema: saves, their searchable chunks, the search log and extension tokens.
-- Every table has row-level security, and grants are spelled out because Supabase no
-- longer exposes new tables to the API by default.

-- ============ Extensions ============
create extension if not exists vector with schema extensions;
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- ============ Enums ============
-- Keep in step with packages/shared/src/item.ts.
create type public.source_type as enum ('web', 'x', 'youtube', 'note');
create type public.item_status as enum ('queued', 'processing', 'ready', 'failed');

create function public.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ============ Items (also the job queue) ============
create table public.items (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  url             text,
  canonical_url   text,
  source          public.source_type not null default 'web',
  title           text,
  author          text,
  site            text,
  note            text,                 -- the user's note
  selection_text  text,                 -- text the user highlighted
  captured_text   text,                 -- page text captured by the extension (input)
  content_text    text,                 -- cleaned text (output of the worker)
  content_hash    text,
  tags            text[] not null default '{}',
  metadata        jsonb not null default '{}'::jsonb,
  -- job state
  status          public.item_status not null default 'queued',
  attempts        int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until    timestamptz,
  error           text,
  -- retrieval
  embedding       extensions.vector(1536), -- average of the chunk embeddings
  -- usage
  saved_at        timestamptz not null default now(),
  last_opened_at  timestamptz,
  open_count      int not null default 0,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint items_url_required check (url is not null or source = 'note'),
  -- Notes have no URL, and a unique constraint allows any number of nulls.
  constraint items_user_canonical_unique unique (user_id, canonical_url)
);

-- id breaks ties, so paging stays stable when many rows share a saved_at (bulk import).
create index items_user_saved_idx on public.items (user_id, saved_at desc, id desc);
create index items_jobs_idx on public.items (next_attempt_at)
  where status in ('queued', 'processing');
create index items_tags_gin on public.items using gin (tags);
create index items_embedding_hnsw on public.items
  using hnsw (embedding extensions.vector_cosine_ops);

create trigger items_updated_at before update on public.items
  for each row execute function public.set_updated_at();

-- ============ Chunks ============
create table public.chunks (
  id              uuid primary key default gen_random_uuid(),
  item_id         uuid not null references public.items (id) on delete cascade,
  user_id         uuid not null references auth.users (id) on delete cascade,
  position        int not null,
  heading         text,
  context         text,                 -- "title | site | heading"
  text            text not null,
  token_count     int not null,
  metadata        jsonb not null default '{}'::jsonb, -- e.g. {"t_start": 123}
  tsv             tsvector generated always as (
                    setweight(to_tsvector('english', coalesce(context, '')), 'A') ||
                    setweight(to_tsvector('english', text), 'B')
                  ) stored,
  embedding       extensions.vector(1536),
  embedding_model text,
  created_at      timestamptz not null default now(),
  unique (item_id, position)            -- also serves lookups by item_id
);

create index chunks_tsv_gin on public.chunks using gin (tsv);
create index chunks_embedding_hnsw on public.chunks
  using hnsw (embedding extensions.vector_cosine_ops) with (m = 16, ef_construction = 64);
create index chunks_user_idx on public.chunks (user_id);

-- ============ Search log ============
create table public.search_log (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  query           text not null,
  filters         jsonb not null default '{}'::jsonb,
  config          text not null,        -- preset name
  result_item_ids uuid[] not null default '{}',
  clicked_item_id uuid,
  clicked_rank    int,
  latency_ms      int,
  created_at      timestamptz not null default now()
);
create index search_log_user_idx on public.search_log (user_id, created_at desc);

-- ============ API tokens (for the extension) ============
create table public.api_tokens (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references auth.users (id) on delete cascade,
  name         text not null,
  token_hash   text not null unique,    -- sha256 hex; the raw token is never stored
  last_used_at timestamptz,
  revoked_at   timestamptz,
  created_at   timestamptz not null default now()
);
create index api_tokens_user_idx on public.api_tokens (user_id);

-- ============ Grants ============
-- Older projects grant everything to every API role, newer ones grant nothing. Start
-- from nothing so both end up the same.
revoke all on public.items, public.chunks, public.search_log, public.api_tokens
  from anon, authenticated, service_role;

grant select, insert, update, delete
  on public.items, public.chunks, public.search_log, public.api_tokens to service_role;

grant select, insert, update, delete on public.items to authenticated;
-- Only the worker writes chunks.
grant select on public.chunks to authenticated;
grant select, insert, update on public.search_log to authenticated;
-- Tokens are created on the server. A user can list, rename and revoke their own, but
-- can't read or replace the hash.
grant select (id, user_id, name, last_used_at, revoked_at, created_at)
  on public.api_tokens to authenticated;
grant update (name, revoked_at) on public.api_tokens to authenticated;

-- ============ Row-level security ============
alter table public.items      enable row level security;
alter table public.chunks     enable row level security;
alter table public.search_log enable row level security;
alter table public.api_tokens enable row level security;

create policy items_own on public.items for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy chunks_read_own on public.chunks for select to authenticated
  using (user_id = (select auth.uid()));

create policy search_log_select on public.search_log for select to authenticated
  using (user_id = (select auth.uid()));
create policy search_log_insert on public.search_log for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy search_log_update on public.search_log for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy api_tokens_select on public.api_tokens for select to authenticated
  using (user_id = (select auth.uid()));
create policy api_tokens_update on public.api_tokens for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ============ Worker functions ============
-- Lease a few due items. SKIP LOCKED lets several workers run at once, and an expired
-- lease (a crashed or timed-out worker) can be claimed again.
create function public.claim_items(p_limit int default 4, p_lock_seconds int default 120)
returns setof public.items
language sql security invoker set search_path = '' as $$
  update public.items i
     set status = 'processing',
         attempts = i.attempts + 1,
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
create function public.replace_chunks(p_item_id uuid, p_chunks jsonb, p_model text)
returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid;
begin
  select user_id into v_user from public.items where id = p_item_id for update;
  if v_user is null then
    raise exception 'item % not found', p_item_id;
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
         locked_until = null
   where id = p_item_id;
end $$;

-- ============ Hybrid search: candidates ============
-- Returns the best keyword and vector matches with their ranks. TypeScript merges them.
-- Runs as the caller, so row-level security applies to signed-in users; the service
-- role relies on the p_user_id filter.
create function public.hybrid_search(
  p_user_id         uuid,
  p_query           text,
  p_query_embedding extensions.vector(1536),
  p_match_count     int default 50,
  p_sources         public.source_type[] default null,
  p_tags            text[] default null,
  p_from            timestamptz default null,
  p_to              timestamptz default null,
  p_opened          boolean default null,
  p_use_keyword     boolean default true,
  p_use_vector      boolean default true
)
returns table (
  chunk_id uuid, item_id uuid, chunk_position int, chunk_context text, chunk_text text,
  chunk_metadata jsonb, kw_rank int, kw_score real, vec_rank int, vec_distance float8
)
language sql stable security invoker
set search_path = public, extensions
set hnsw.ef_search = 100
-- Filters run after the index scan, so keep scanning until enough rows pass them.
set hnsw.iterative_scan = relaxed_order
as $$
  with allowed as (
    select i.id from public.items i
    where i.user_id = p_user_id
      and (p_sources is null or i.source = any (p_sources))
      and (p_tags    is null or i.tags && p_tags)
      and (p_from    is null or i.saved_at >= p_from)
      and (p_to      is null or i.saved_at <  p_to)
      and (p_opened  is null or p_opened = (i.last_opened_at is not null))
  ),
  q as (select websearch_to_tsquery('english', p_query) as tsq),
  kw as (
    select s.id, row_number() over (order by s.score desc, s.id)::int as rnk, s.score
    from (
      select c.id, ts_rank_cd(c.tsv, q.tsq, 32) as score
      from public.chunks c, q
      where p_use_keyword and c.user_id = p_user_id and c.tsv @@ q.tsq
        and c.item_id in (select id from allowed)
      order by score desc, c.id
      limit p_match_count
    ) s
  ),
  vec as (
    select s.id, row_number() over (order by s.dist, s.id)::int as rnk, s.dist
    from (
      select c.id, c.embedding <=> p_query_embedding as dist
      from public.chunks c
      where p_use_vector and p_query_embedding is not null and c.embedding is not null
        and c.user_id = p_user_id
        and c.item_id in (select id from allowed)
      order by c.embedding <=> p_query_embedding
      limit p_match_count
    ) s
  )
  select c.id, c.item_id, c.position, c.context, c.text, c.metadata,
         kw.rnk, kw.score::real, vec.rnk, vec.dist
  from kw
  full outer join vec on vec.id = kw.id
  join public.chunks c on c.id = coalesce(kw.id, vec.id);
$$;

-- ============ Related items ============
create function public.related_items(p_item_id uuid, p_limit int default 5)
returns table (item_id uuid, title text, url text, source public.source_type, similarity float8)
language sql stable security invoker set search_path = public, extensions as $$
  select i.id, i.title, i.url, i.source,
         1 - (i.embedding <=> (select embedding from public.items where id = p_item_id))
  from public.items i
  where i.id <> p_item_id
    and i.embedding is not null
    and i.user_id = (select user_id from public.items where id = p_item_id)
  order by i.embedding <=> (select embedding from public.items where id = p_item_id)
  limit p_limit;
$$;

-- ============ Function access ============
-- Postgres lets everyone run a new function, and some projects also grant the API roles.
revoke execute on function
  public.set_updated_at(),
  public.claim_items(int, int),
  public.replace_chunks(uuid, jsonb, text),
  public.hybrid_search,
  public.related_items
from public, anon, authenticated, service_role;

grant execute on function
  public.claim_items(int, int),
  public.replace_chunks(uuid, jsonb, text)
to service_role;

grant execute on function public.hybrid_search, public.related_items
to authenticated, service_role;
