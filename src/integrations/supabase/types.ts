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
    PostgrestVersion: "14.17"
  }
  public: {
    Tables: {
      books: {
        Row: {
          author: string
          cover_url: string | null
          created_at: string
          current_chapter: number
          description: string
          id: string
          last_read_at: string | null
          mode: string
          next_url: string | null
          progress: number
          queue_pos: number | null
          rating: number
          scraped_author: string | null
          scraped_cover_url: string | null
          scraped_title: string | null
          scroll_pos: number
          series: string | null
          shelves: string[]
          slug: string
          source_url: string
          status: string
          tags: string[]
          title: string
          updated_at: string
          updating: boolean
          user_id: string
          volume: string | null
        }
        ComputedFields: never
        Insert: {
          author?: string
          cover_url?: string | null
          created_at?: string
          current_chapter?: number
          description?: string
          id?: string
          last_read_at?: string | null
          mode?: string
          next_url?: string | null
          progress?: number
          queue_pos?: number | null
          rating?: number
          scraped_author?: string | null
          scraped_cover_url?: string | null
          scraped_title?: string | null
          scroll_pos?: number
          series?: string | null
          shelves?: string[]
          slug: string
          source_url: string
          status?: string
          tags?: string[]
          title: string
          updated_at?: string
          updating?: boolean
          user_id: string
          volume?: string | null
        }
        Update: {
          author?: string
          cover_url?: string | null
          created_at?: string
          current_chapter?: number
          description?: string
          id?: string
          last_read_at?: string | null
          mode?: string
          next_url?: string | null
          progress?: number
          queue_pos?: number | null
          rating?: number
          scraped_author?: string | null
          scraped_cover_url?: string | null
          scraped_title?: string | null
          scroll_pos?: number
          series?: string | null
          shelves?: string[]
          slug?: string
          source_url?: string
          status?: string
          tags?: string[]
          title?: string
          updated_at?: string
          updating?: boolean
          user_id?: string
          volume?: string | null
        }
        Relationships: []
      }
      chapters: {
        Row: {
          book_id: string
          content: string
          content_html: string | null
          created_at: string
          flagged: boolean
          id: string
          n: number
          read: boolean
          title: string
          url: string | null
          user_id: string
          words: number
        }
        ComputedFields: never
        Insert: {
          book_id: string
          content?: string
          content_html?: string | null
          created_at?: string
          flagged?: boolean
          id?: string
          n: number
          read?: boolean
          title: string
          url?: string | null
          user_id: string
          words?: number
        }
        Update: {
          book_id?: string
          content?: string
          content_html?: string | null
          created_at?: string
          flagged?: boolean
          id?: string
          n?: number
          read?: boolean
          title?: string
          url?: string | null
          user_id?: string
          words?: number
        }
        Relationships: [
          {
            foreignKeyName: "chapters_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      highlights: {
        Row: {
          book_id: string
          chapter_id: string
          chapter_n: number
          chapter_title: string
          color: string
          created_at: string
          id: string
          note: string
          text: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          chapter_id: string
          chapter_n: number
          chapter_title?: string
          color?: string
          created_at?: string
          id?: string
          note?: string
          text: string
          user_id: string
        }
        Update: {
          book_id?: string
          chapter_id?: string
          chapter_n?: number
          chapter_title?: string
          color?: string
          created_at?: string
          id?: string
          note?: string
          text?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "highlights_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "highlights_chapter_id_fkey"
            columns: ["chapter_id"]
            isOneToOne: false
            referencedRelation: "chapters"
            referencedColumns: ["id"]
          },
        ]
      }
      notes: {
        Row: {
          body: string
          created_at: string
          id: string
          pinned: boolean
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          pinned?: boolean
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reader_prefs: {
        Row: {
          data: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          data?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          data?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      reading_book_days: {
        Row: {
          book_id: string
          day: string
          seconds: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          book_id: string
          day: string
          seconds?: number
          user_id?: string
        }
        Update: {
          book_id?: string
          day?: string
          seconds?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reading_book_days_book_id_fkey"
            columns: ["book_id"]
            isOneToOne: false
            referencedRelation: "books"
            referencedColumns: ["id"]
          },
        ]
      }
      reading_days: {
        Row: {
          day: string
          seconds: number
          user_id: string
          words: number
        }
        ComputedFields: never
        Insert: {
          day: string
          seconds?: number
          user_id: string
          words?: number
        }
        Update: {
          day?: string
          seconds?: number
          user_id?: string
          words?: number
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      log_book_reading: {
        Args: { p_book: string; p_day: string; p_seconds: number }
        Returns: undefined
      }
      log_reading: {
        Args: { p_day: string; p_seconds: number; p_words: number }
        Returns: undefined
      }
      move_chapter: {
        Args: { p_id: string; p_target: number }
        Returns: number
      }
      rename_chapters_by_number: {
        Args: { p_book_id: string }
        Returns: number
      }
      renumber_chapters: { Args: { p_book_id: string }; Returns: number }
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
