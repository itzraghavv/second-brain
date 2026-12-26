import type { Database as Generated } from "./db.types";

type Override<T, U> = Omit<T, keyof U> & U;
type Functions = Generated["public"]["Functions"];
type Row<Name extends "hybrid_search" | "open_item" | "related_items"> =
  Functions[Name]["Returns"][number];

/**
 * The generated types, corrected where the generator can't know that a function takes or
 * returns null. They live here because `pnpm db:types` rewrites db.types.ts.
 */
export type Database = Override<
  Generated,
  {
    public: Override<
      Generated["public"],
      {
        Functions: Override<
          Functions,
          {
            hybrid_search: {
              Args: Override<
                Functions["hybrid_search"]["Args"],
                { p_query_embedding: string | null }
              >;
              Returns: Override<
                Row<"hybrid_search">,
                {
                  chunk_context: string | null;
                  kw_rank: number | null;
                  kw_score: number | null;
                  vec_rank: number | null;
                  vec_distance: number | null;
                }
              >[];
            };
            open_item: {
              Args: Functions["open_item"]["Args"];
              Returns: Override<Row<"open_item">, { url: string | null }>[];
            };
            related_items: {
              Args: Functions["related_items"]["Args"];
              Returns: Override<
                Row<"related_items">,
                { title: string | null; url: string | null }
              >[];
            };
          }
        >;
      }
    >;
  }
>;
