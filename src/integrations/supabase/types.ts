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
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      daily_closings: {
        Row: {
          actor: string
          business_date: string
          created_at: string
          declared: number | null
          id: number
          kind: string
          note: string | null
          snapshot: Json | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          business_date: string
          created_at?: string
          declared?: number | null
          id?: never
          kind: string
          note?: string | null
          snapshot?: Json | null
        }
        Update: {
          actor?: string
          business_date?: string
          created_at?: string
          declared?: number | null
          id?: never
          kind?: string
          note?: string | null
          snapshot?: Json | null
        }
        Relationships: []
      }
      finance_case_events: {
        Row: {
          actor: string
          case_id: number
          created_at: string
          id: number
          note: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          actor: string
          case_id: number
          created_at?: string
          id?: never
          note?: string | null
          status: string
        }
        Update: {
          actor?: string
          case_id?: number
          created_at?: string
          id?: never
          note?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "finance_case_events_case_id_fkey"
            columns: ["case_id"]
            isOneToOne: false
            referencedRelation: "finance_cases"
            referencedColumns: ["id"]
          },
        ]
      }
      finance_cases: {
        Row: {
          actual: number | null
          detected_at: string
          expected: number | null
          id: number
          kind: string
          order_id: string | null
          reference: string
          status: string
          test: boolean
        }
        ComputedFields: never
        Insert: {
          actual?: number | null
          detected_at?: string
          expected?: number | null
          id?: never
          kind: string
          order_id?: string | null
          reference: string
          status?: string
          test: boolean
        }
        Update: {
          actual?: number | null
          detected_at?: string
          expected?: number | null
          id?: never
          kind?: string
          order_id?: string | null
          reference?: string
          status?: string
          test?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "finance_cases_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "finance_cases_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      menu_categories: {
        Row: {
          id: string
          is_active: boolean
          name: string
          sort: number
        }
        ComputedFields: never
        Insert: {
          id?: string
          is_active?: boolean
          name: string
          sort?: number
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
          sort?: number
        }
        Relationships: []
      }
      menu_items: {
        Row: {
          category_id: string
          description: string | null
          id: string
          image_url: string | null
          is_active: boolean
          name: string
          options: NonNullable<Json>
          price: number
          sort: number
        }
        ComputedFields: never
        Insert: {
          category_id: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name: string
          options?: NonNullable<Json>
          price: number
          sort?: number
        }
        Update: {
          category_id?: string
          description?: string | null
          id?: string
          image_url?: string | null
          is_active?: boolean
          name?: string
          options?: NonNullable<Json>
          price?: number
          sort?: number
        }
        Relationships: [
          {
            foreignKeyName: "menu_items_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "menu_categories"
            referencedColumns: ["id"]
          },
        ]
      }
      order_events: {
        Row: {
          actor: string | null
          created_at: string
          event: string
          id: number
          order_id: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          created_at?: string
          event: string
          id?: never
          order_id: string
        }
        Update: {
          actor?: string | null
          created_at?: string
          event?: string
          id?: never
          order_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "order_facts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_events_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          accepted_at: string | null
          access_token: string
          closed_at: string | null
          created_at: string
          customer_name: string
          customer_phone: string
          delivery_address: string | null
          delivery_fee: number
          fulfilment: string
          id: string
          invoice_id: string | null
          invoice_url: string | null
          items: NonNullable<Json>
          note: string | null
          order_no: number
          paid_at: string | null
          payment_id: string | null
          payment_status: string
          ready_at: string | null
          ready_minutes: number | null
          reject_reason: string | null
          request_id: string
          status: string
          subtotal: number
          test: boolean | null
          total: number
        }
        ComputedFields: never
        Insert: {
          accepted_at?: string | null
          access_token?: string
          closed_at?: string | null
          created_at?: string
          customer_name: string
          customer_phone: string
          delivery_address?: string | null
          delivery_fee?: number
          fulfilment: string
          id?: string
          invoice_id?: string | null
          invoice_url?: string | null
          items: NonNullable<Json>
          note?: string | null
          order_no?: never
          paid_at?: string | null
          payment_id?: string | null
          payment_status?: string
          ready_at?: string | null
          ready_minutes?: number | null
          reject_reason?: string | null
          request_id: string
          status?: string
          subtotal: number
          test?: boolean | null
          total: number
        }
        Update: {
          accepted_at?: string | null
          access_token?: string
          closed_at?: string | null
          created_at?: string
          customer_name?: string
          customer_phone?: string
          delivery_address?: string | null
          delivery_fee?: number
          fulfilment?: string
          id?: string
          invoice_id?: string | null
          invoice_url?: string | null
          items?: NonNullable<Json>
          note?: string | null
          order_no?: never
          paid_at?: string | null
          payment_id?: string | null
          payment_status?: string
          ready_at?: string | null
          ready_minutes?: number | null
          reject_reason?: string | null
          request_id?: string
          status?: string
          subtotal?: number
          test?: boolean | null
          total?: number
        }
        Relationships: []
      }
      phone_codes: {
        Row: {
          attempts: number
          code_hash: string
          created_at: string
          expires_at: string
          id: string
          phone: string
          used_at: string | null
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          code_hash: string
          created_at?: string
          expires_at: string
          id?: string
          phone: string
          used_at?: string | null
        }
        Update: {
          attempts?: number
          code_hash?: string
          created_at?: string
          expires_at?: string
          id?: string
          phone?: string
          used_at?: string | null
        }
        Relationships: []
      }
      provider_payments: {
        Row: {
          amount: number
          created_at: string
          currency: string
          fee: number | null
          id: string
          invoice_id: string | null
          method: string | null
          order_ref: string | null
          refunded: number
          refunded_at: string | null
          status: string
          synced_at: string
          test: boolean
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at: string
          currency: string
          fee?: number | null
          id: string
          invoice_id?: string | null
          method?: string | null
          order_ref?: string | null
          refunded?: number
          refunded_at?: string | null
          status: string
          synced_at?: string
          test: boolean
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          fee?: number | null
          id?: string
          invoice_id?: string | null
          method?: string | null
          order_ref?: string | null
          refunded?: number
          refunded_at?: string | null
          status?: string
          synced_at?: string
          test?: boolean
        }
        Relationships: []
      }
      provider_settlement_lines: {
        Row: {
          amount: number
          fee: number
          line: number
          payment_amount: number | null
          payment_id: string | null
          settlement_id: string
          type: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          fee: number
          line: number
          payment_amount?: number | null
          payment_id?: string | null
          settlement_id: string
          type: string
        }
        Update: {
          amount?: number
          fee?: number
          line?: number
          payment_amount?: number | null
          payment_id?: string | null
          settlement_id?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "provider_settlement_lines_settlement_id_fkey"
            columns: ["settlement_id"]
            isOneToOne: false
            referencedRelation: "provider_settlements"
            referencedColumns: ["id"]
          },
        ]
      }
      provider_settlements: {
        Row: {
          amount: number
          created_at: string
          currency: string
          fee: number
          id: string
          lines: number
          synced_at: string
          test: boolean
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at: string
          currency: string
          fee: number
          id: string
          lines: number
          synced_at?: string
          test: boolean
        }
        Update: {
          amount?: number
          created_at?: string
          currency?: string
          fee?: number
          id?: string
          lines?: number
          synced_at?: string
          test?: boolean
        }
        Relationships: []
      }
      provider_syncs: {
        Row: {
          actor: string | null
          finished_at: string | null
          from_at: string
          id: number
          page: number
          settlements_ok: boolean | null
          stage: string
          started_at: string
          test: boolean
          to_at: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          finished_at?: string | null
          from_at: string
          id?: never
          page?: number
          settlements_ok?: boolean | null
          stage?: string
          started_at?: string
          test: boolean
          to_at: string
        }
        Update: {
          actor?: string | null
          finished_at?: string | null
          from_at?: string
          id?: never
          page?: number
          settlements_ok?: boolean | null
          stage?: string
          started_at?: string
          test?: boolean
          to_at?: string
        }
        Relationships: []
      }
      report_exports: {
        Row: {
          actor: string
          created_at: string
          format: string
          id: number
          period: string
          report: string
          row_count: number
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          format: string
          id?: never
          period: string
          report: string
          row_count: number
        }
        Update: {
          actor?: string
          created_at?: string
          format?: string
          id?: never
          period?: string
          report?: string
          row_count?: number
        }
        Relationships: []
      }
      sales_targets: {
        Row: {
          actor: string
          created_at: string
          id: number
          metric: string
          period: string
          valid_from: string
          value: number | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          created_at?: string
          id?: never
          metric: string
          period: string
          valid_from: string
          value?: number | null
        }
        Update: {
          actor?: string
          created_at?: string
          id?: never
          metric?: string
          period?: string
          valid_from?: string
          value?: number | null
        }
        Relationships: []
      }
      staff: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      store_settings: {
        Row: {
          branch_at: string | null
          branch_by: string | null
          branch_load: string
          delivery_enabled: boolean
          delivery_fee: number
          id: boolean
          is_open: boolean
          operations: NonNullable<Json>
          pause_reason: string | null
          paused_until: string | null
        }
        ComputedFields: never
        Insert: {
          branch_at?: string | null
          branch_by?: string | null
          branch_load?: string
          delivery_enabled?: boolean
          delivery_fee?: number
          id?: boolean
          is_open?: boolean
          operations?: NonNullable<Json>
          pause_reason?: string | null
          paused_until?: string | null
        }
        Update: {
          branch_at?: string | null
          branch_by?: string | null
          branch_load?: string
          delivery_enabled?: boolean
          delivery_fee?: number
          id?: boolean
          is_open?: boolean
          operations?: NonNullable<Json>
          pause_reason?: string | null
          paused_until?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      order_facts: {
        Row: {
          accept_s: number | null
          accepted_at: string | null
          arrived_at: string | null
          closed_at: string | null
          created_at: string | null
          customer_name: string | null
          customer_phone: string | null
          delivery_fee: number | null
          id: string | null
          invoice_id: string | null
          items: Json | null
          kind: string | null
          leave_s: number | null
          life_s: number | null
          method: string | null
          money_at: string | null
          order_no: number | null
          outcome: string | null
          payment_id: string | null
          payment_status: string | null
          prepare_s: number | null
          ready_at: string | null
          refund_state: string | null
          reject_reason: string | null
          reversed_at: string | null
          sale: boolean | null
          status: string | null
          subtotal: number | null
          test: boolean | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          accept_s?: never
          accepted_at?: string | null
          arrived_at?: never
          closed_at?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivery_fee?: number | null
          id?: string | null
          invoice_id?: string | null
          items?: Json | null
          kind?: never
          leave_s?: never
          life_s?: never
          method?: never
          money_at?: never
          order_no?: number | null
          outcome?: never
          payment_id?: string | null
          payment_status?: string | null
          prepare_s?: never
          ready_at?: string | null
          refund_state?: never
          reject_reason?: string | null
          reversed_at?: never
          sale?: never
          status?: string | null
          subtotal?: number | null
          test?: never
          total?: number | null
        }
        Update: {
          accept_s?: never
          accepted_at?: string | null
          arrived_at?: never
          closed_at?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          delivery_fee?: number | null
          id?: string | null
          invoice_id?: string | null
          items?: Json | null
          kind?: never
          leave_s?: never
          life_s?: never
          method?: never
          money_at?: never
          order_no?: number | null
          outcome?: never
          payment_id?: string | null
          payment_status?: string | null
          prepare_s?: never
          ready_at?: string | null
          refund_state?: never
          reject_reason?: string | null
          reversed_at?: never
          sale?: never
          status?: string | null
          subtotal?: number | null
          test?: never
          total?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      case_list: {
        Args: {
          p_limit: number
          p_offset: number
          p_status: string
          p_test: boolean
        }
        Returns: Json
      }
      case_review: {
        Args: {
          p_actor: string
          p_id: number
          p_note: string
          p_seen: string
          p_status: string
        }
        Returns: boolean
      }
      closing_add: {
        Args: {
          p_actor: string
          p_date: string
          p_declared: number
          p_kind: string
          p_note: string
          p_seen: number
          p_snapshot: Json
        }
        Returns: boolean
      }
      closing_list: { Args: { p_date: string; p_limit: number }; Returns: Json }
      closing_missing: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      export_add: {
        Args: {
          p_actor: string
          p_format: string
          p_period: string
          p_report: string
          p_rows: number
        }
        Returns: undefined
      }
      export_list: { Args: Record<PropertyKey, never>; Returns: Json }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      reconcile: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: {
          actual: number
          at: string
          detail: string
          expected: number
          kind: string
          order_id: string
          order_no: number
          reference: string
        }[]
      }
      report_clock: { Args: { t: string }; Returns: string }
      report_customers: {
        Args: { p_from: string; p_now: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      report_finance: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      report_hours: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      report_operations: {
        Args: {
          p_from: string
          p_limits: number[]
          p_test: boolean
          p_to: string
        }
        Returns: Json
      }
      report_orders: {
        Args: {
          p_filter: Json
          p_from: string
          p_limit: number
          p_list: string
          p_offset: number
          p_test: boolean
          p_to: string
        }
        Returns: Json
      }
      report_payment: { Args: { p_id: string }; Returns: Json }
      report_products: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      report_reconciliation: {
        Args: {
          p_from: string
          p_kind: string
          p_limit: number
          p_offset: number
          p_test: boolean
          p_to: string
        }
        Returns: Json
      }
      report_refunded_at: {
        Args: { p_closed: string; p_order: string }
        Returns: string
      }
      report_rejections: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      report_series: {
        Args: {
          p_from: string
          p_item?: string
          p_step: string
          p_test: boolean
          p_to: string
        }
        Returns: Json
      }
      report_settlements: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      report_summary: {
        Args: { p_from: string; p_test: boolean; p_to: string }
        Returns: Json
      }
      sync_known: { Args: { p_ids: string[] }; Returns: Json }
      sync_next: {
        Args: { p_id: number; p_next: number; p_settlements_ok: boolean }
        Returns: number
      }
      sync_payments: {
        Args: { p_id: number; p_next: number; p_payments: Json }
        Returns: undefined
      }
      sync_read: { Args: { p_id: number }; Returns: Json }
      sync_settlement: {
        Args: { p_id: number; p_lines: Json; p_settlement: Json }
        Returns: undefined
      }
      sync_start: {
        Args: { p_actor: string; p_from: string; p_test: boolean; p_to: string }
        Returns: number
      }
      target_add: {
        Args: {
          p_actor: string
          p_from: string
          p_metric: string
          p_period: string
          p_value: number
        }
        Returns: undefined
      }
      target_list: { Args: Record<PropertyKey, never>; Returns: Json }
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
