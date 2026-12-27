export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      allowed_emails: {
        Row: {
          created_at: string;
          email: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
        };
        Update: {
          created_at?: string;
          email?: string;
        };
        Relationships: [];
      };
      api_tokens: {
        Row: {
          created_at: string;
          id: string;
          last_used_at: string | null;
          name: string;
          revoked_at: string | null;
          token_hash: string;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: string;
          last_used_at?: string | null;
          name: string;
          revoked_at?: string | null;
          token_hash: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_used_at?: string | null;
          name?: string;
          revoked_at?: string | null;
          token_hash?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      chunks: {
        Row: {
          context: string | null;
          created_at: string;
          embedding: string | null;
          embedding_model: string | null;
          heading: string | null;
          id: string;
          item_id: string;
          metadata: NonNullable<Json>;
          position: number;
          text: string;
          token_count: number;
          tsv: unknown;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          context?: string | null;
          created_at?: string;
          embedding?: string | null;
          embedding_model?: string | null;
          heading?: string | null;
          id?: string;
          item_id: string;
          metadata?: NonNullable<Json>;
          position: number;
          text: string;
          token_count: number;
          tsv?: never;
          user_id: string;
        };
        Update: {
          context?: string | null;
          created_at?: string;
          embedding?: string | null;
          embedding_model?: string | null;
          heading?: string | null;
          id?: string;
          item_id?: string;
          metadata?: NonNullable<Json>;
          position?: number;
          text?: string;
          token_count?: number;
          tsv?: never;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chunks_item_id_fkey";
            columns: ["item_id"];
            isOneToOne: false;
            referencedRelation: "items";
            referencedColumns: ["id"];
          },
        ];
      };
      items: {
        Row: {
          attempts: number;
          author: string | null;
          canonical_url: string | null;
          captured_text: string | null;
          claim_id: string | null;
          content_hash: string | null;
          content_text: string | null;
          created_at: string;
          embedding: string | null;
          error: string | null;
          id: string;
          last_opened_at: string | null;
          locked_until: string | null;
          metadata: NonNullable<Json>;
          next_attempt_at: string;
          note: string | null;
          open_count: number;
          saved_at: string;
          selection_text: string | null;
          site: string | null;
          source: Database["public"]["Enums"]["source_type"];
          status: Database["public"]["Enums"]["item_status"];
          tags: string[];
          title: string | null;
          updated_at: string;
          url: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          attempts?: number;
          author?: string | null;
          canonical_url?: string | null;
          captured_text?: string | null;
          claim_id?: string | null;
          content_hash?: string | null;
          content_text?: string | null;
          created_at?: string;
          embedding?: string | null;
          error?: string | null;
          id?: string;
          last_opened_at?: string | null;
          locked_until?: string | null;
          metadata?: NonNullable<Json>;
          next_attempt_at?: string;
          note?: string | null;
          open_count?: number;
          saved_at?: string;
          selection_text?: string | null;
          site?: string | null;
          source?: Database["public"]["Enums"]["source_type"];
          status?: Database["public"]["Enums"]["item_status"];
          tags?: string[];
          title?: string | null;
          updated_at?: string;
          url?: string | null;
          user_id?: string;
        };
        Update: {
          attempts?: number;
          author?: string | null;
          canonical_url?: string | null;
          captured_text?: string | null;
          claim_id?: string | null;
          content_hash?: string | null;
          content_text?: string | null;
          created_at?: string;
          embedding?: string | null;
          error?: string | null;
          id?: string;
          last_opened_at?: string | null;
          locked_until?: string | null;
          metadata?: NonNullable<Json>;
          next_attempt_at?: string;
          note?: string | null;
          open_count?: number;
          saved_at?: string;
          selection_text?: string | null;
          site?: string | null;
          source?: Database["public"]["Enums"]["source_type"];
          status?: Database["public"]["Enums"]["item_status"];
          tags?: string[];
          title?: string | null;
          updated_at?: string;
          url?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      search_log: {
        Row: {
          clicked_item_id: string | null;
          clicked_rank: number | null;
          config: string;
          created_at: string;
          filters: NonNullable<Json>;
          id: string;
          latency_ms: number | null;
          query: string;
          result_item_ids: string[];
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          clicked_item_id?: string | null;
          clicked_rank?: number | null;
          config: string;
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          latency_ms?: number | null;
          query: string;
          result_item_ids?: string[];
          user_id?: string;
        };
        Update: {
          clicked_item_id?: string | null;
          clicked_rank?: number | null;
          config?: string;
          created_at?: string;
          filters?: NonNullable<Json>;
          id?: string;
          latency_ms?: number | null;
          query?: string;
          result_item_ids?: string[];
          user_id?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_aliases: {
        Args: { p_canonical_url: string; p_metadata: Json; p_urls: string[] };
        Returns: Json;
      };
      append_paragraph: {
        Args: { p_addition: string; p_text: string };
        Returns: string;
      };
      claim_items: {
        Args: {
          p_item_id?: string;
          p_limit?: number;
          p_lock_seconds?: number;
          p_max_attempts?: number;
        };
        Returns: {
          attempts: number;
          author: string | null;
          canonical_url: string | null;
          captured_text: string | null;
          claim_id: string | null;
          content_hash: string | null;
          content_text: string | null;
          created_at: string;
          embedding: string | null;
          error: string | null;
          id: string;
          last_opened_at: string | null;
          locked_until: string | null;
          metadata: NonNullable<Json>;
          next_attempt_at: string;
          note: string | null;
          open_count: number;
          saved_at: string;
          selection_text: string | null;
          site: string | null;
          source: Database["public"]["Enums"]["source_type"];
          status: Database["public"]["Enums"]["item_status"];
          tags: string[];
          title: string | null;
          updated_at: string;
          url: string | null;
          user_id: string;
        }[];
        SetofOptions: {
          from: "*";
          to: "items";
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      finish_item: {
        Args: {
          p_chunks?: Json;
          p_claim_id: string;
          p_content_hash: string;
          p_error?: string;
          p_item_id: string;
          p_model: string;
          p_truncated: boolean;
        };
        Returns: boolean;
      };
      hybrid_search: {
        Args: {
          p_from?: string;
          p_match_count?: number;
          p_opened?: boolean;
          p_query: string;
          p_query_embedding: string;
          p_sources?: Database["public"]["Enums"]["source_type"][];
          p_tags?: string[];
          p_to?: string;
          p_use_keyword?: boolean;
          p_use_vector?: boolean;
          p_user_id: string;
        };
        Returns: {
          chunk_context: string;
          chunk_id: string;
          chunk_metadata: Json;
          chunk_position: number;
          chunk_text: string;
          item_id: string;
          kw_rank: number;
          kw_score: number;
          vec_distance: number;
          vec_rank: number;
        }[];
      };
      list_tags: {
        Args: { p_limit?: number; p_user_id: string };
        Returns: {
          saves: number;
          tag: string;
        }[];
      };
      open_item: {
        Args: { p_item_id: string; p_search_id?: string; p_user_id: string };
        Returns: {
          source: Database["public"]["Enums"]["source_type"];
          url: string;
        }[];
      };
      related_items: {
        Args: { p_item_id: string; p_limit?: number };
        Returns: {
          item_id: string;
          similarity: number;
          source: Database["public"]["Enums"]["source_type"];
          title: string;
          url: string;
        }[];
      };
      replace_chunks: {
        Args: {
          p_chunks: Json;
          p_claim_id: string;
          p_item_id: string;
          p_model: string;
        };
        Returns: boolean;
      };
      require_allowed_email: { Args: { event: Json }; Returns: Json };
      save_item: {
        Args: {
          p_author?: string;
          p_canonical_url?: string;
          p_captured_text?: string;
          p_note?: string;
          p_selection?: string;
          p_source: Database["public"]["Enums"]["source_type"];
          p_tags?: string[];
          p_title?: string;
          p_url?: string;
          p_user_id: string;
        };
        Returns: {
          duplicate: boolean;
          item_id: string;
        }[];
      };
      store_page: {
        Args: {
          p_author?: string;
          p_canonical_url: string;
          p_claim_id: string;
          p_item_id: string;
          p_site?: string;
          p_text: string;
          p_title?: string;
          p_transcript_missing?: boolean;
        };
        Returns: string;
      };
      wake_worker: { Args: Record<PropertyKey, never>; Returns: undefined };
    };
    Enums: {
      item_status: "queued" | "processing" | "ready" | "failed";
      source_type: "web" | "x" | "youtube" | "note";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      item_status: ["queued", "processing", "ready", "failed"],
      source_type: ["web", "x", "youtube", "note"],
    },
  },
} as const;
