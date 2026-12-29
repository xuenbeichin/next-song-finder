export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      song_analysis: {
        Row: {
          chords: Json | null
          created_at: string
          lyrics: Json | null
          lyrics_at: string | null
          scan_at: string | null
          style: Json | null
          style_at: string | null
          style_checked: boolean
          timbre: Json | null
          track_id: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          chords?: Json | null
          created_at?: string
          lyrics?: Json | null
          lyrics_at?: string | null
          scan_at?: string | null
          style?: Json | null
          style_at?: string | null
          style_checked?: boolean
          timbre?: Json | null
          track_id: string
          updated_at?: string
          version?: number
        }
        Update: {
          chords?: Json | null
          created_at?: string
          lyrics?: Json | null
          lyrics_at?: string | null
          scan_at?: string | null
          style?: Json | null
          style_at?: string | null
          style_checked?: boolean
          timbre?: Json | null
          track_id?: string
          updated_at?: string
          version?: number
        }
        Relationships: []
      }
      song_catalog: {
        Row: {
          details_at: string
          input_hash: string
          payload: NonNullable<Json>
          track_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          details_at?: string
          input_hash: string
          payload: NonNullable<Json>
          track_id: string
          updated_at?: string
        }
        Update: {
          details_at?: string
          input_hash?: string
          payload?: NonNullable<Json>
          track_id?: string
          updated_at?: string
        }
        Relationships: []
      }
      song_discovery: {
        Row: {
          attempts: number
          candidates: Json | null
          created_at: string
          discovery_key: string
          genres: NonNullable<Json>
          latest_revision: string | null
          progress: number
          reference: Json | null
          reference_id: string
          refresh_after: string
          remaining_ticks: number
          retry_at: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          candidates?: Json | null
          created_at?: string
          discovery_key: string
          genres?: NonNullable<Json>
          latest_revision?: string | null
          progress?: number
          reference?: Json | null
          reference_id: string
          refresh_after?: string
          remaining_ticks?: number
          retry_at?: string
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          candidates?: Json | null
          created_at?: string
          discovery_key?: string
          genres?: NonNullable<Json>
          latest_revision?: string | null
          progress?: number
          reference?: Json | null
          reference_id?: string
          refresh_after?: string
          remaining_ticks?: number
          retry_at?: string
          status?: string
          updated_at?: string
        }
        Relationships: []
      }
      song_discovery_snapshots: {
        Row: {
          created_at: string
          discovery_key: string
          payload: NonNullable<Json>
          revision: string
          scoring_version: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          discovery_key: string
          payload: NonNullable<Json>
          revision?: string
          scoring_version: number
        }
        Update: {
          created_at?: string
          discovery_key?: string
          payload?: NonNullable<Json>
          revision?: string
          scoring_version?: number
        }
        Relationships: []
      }
      song_features: {
        Row: {
          attempts: number
          blocked: NonNullable<Json>
          checks: NonNullable<Json>
          evidence: NonNullable<Json>
          input_hash: string
          payload: NonNullable<Json>
          retry_at: string
          sound_vec: string | null
          theme_vec: string | null
          track_id: string
          updated_at: string
          vectors: NonNullable<Json>
          version: number
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          blocked?: NonNullable<Json>
          checks?: NonNullable<Json>
          evidence?: NonNullable<Json>
          input_hash: string
          payload?: NonNullable<Json>
          retry_at?: string
          sound_vec?: string | null
          theme_vec?: string | null
          track_id: string
          updated_at?: string
          vectors?: NonNullable<Json>
          version?: number
        }
        Update: {
          attempts?: number
          blocked?: NonNullable<Json>
          checks?: NonNullable<Json>
          evidence?: NonNullable<Json>
          input_hash?: string
          payload?: NonNullable<Json>
          retry_at?: string
          sound_vec?: string | null
          theme_vec?: string | null
          track_id?: string
          updated_at?: string
          vectors?: NonNullable<Json>
          version?: number
        }
        Relationships: []
      }
      song_processing_control: {
        Row: {
          callback_secret: string | null
          callback_url: string | null
          cooldown_until: string | null
          last_wake: string | null
          lease_token: string | null
          lease_until: string | null
          paused_detail: Json | null
          paused_reason: string | null
          provider_next: NonNullable<Json>
          rate_failures: number
          singleton: boolean
        }
        ComputedFields: never
        Insert: {
          callback_secret?: string | null
          callback_url?: string | null
          cooldown_until?: string | null
          last_wake?: string | null
          lease_token?: string | null
          lease_until?: string | null
          paused_detail?: Json | null
          paused_reason?: string | null
          provider_next?: NonNullable<Json>
          rate_failures?: number
          singleton?: boolean
        }
        Update: {
          callback_secret?: string | null
          callback_url?: string | null
          cooldown_until?: string | null
          last_wake?: string | null
          lease_token?: string | null
          lease_until?: string | null
          paused_detail?: Json | null
          paused_reason?: string | null
          provider_next?: NonNullable<Json>
          rate_failures?: number
          singleton?: boolean
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      songmatch_claim: { Args: Record<PropertyKey, never>; Returns: string }
      songmatch_neighbors: {
        Args: { k?: number; ref: string; ver: number }
        Returns: {
          checks: Json
          payload: Json
          track_id: string
        }[]
      }
      songmatch_pace: {
        Args: { gap_ms: number; provider: string }
        Returns: number
      }
      songmatch_publish: {
        Args: { contents: Json; key: string; scoring: number; token: string }
        Returns: string
      }
      songmatch_release: { Args: { token: string }; Returns: undefined }
      songmatch_wake: { Args: Record<PropertyKey, never>; Returns: undefined }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
