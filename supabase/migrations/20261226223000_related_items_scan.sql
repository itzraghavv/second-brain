-- related_items keeps only the rows of one user, but that filter runs after the index
-- scan. When other users' items were closer, the scan ended before it reached any of this
-- user's, and the result was short or empty. Keep scanning until there are enough rows.

-- Loads pgvector into this session. Its settings can't be attached to a function before.
do $$ begin perform '[1]'::extensions.vector; end $$;

alter function public.related_items(uuid, int) set hnsw.ef_search = 100;
alter function public.related_items(uuid, int) set hnsw.iterative_scan = strict_order;
