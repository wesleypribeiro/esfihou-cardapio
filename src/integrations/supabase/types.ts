export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18";
  };
  public: {
    Tables: {
      abandoned_cart: {
        Row: {
          cart: Json;
          client_token: string | null;
          company_id: string;
          converted_order_id: string | null;
          created_at: string;
          customer_name: string;
          expires_at: string;
          id: string;
          last_recovery_at: string | null;
          phone_number: string;
          public_token: string;
          recovery_attempts: number;
          recovery_due_at: string;
          status: string;
          subtotal: number;
          updated_at: string;
        };
        Insert: {
          cart: Json;
          client_token?: string | null;
          company_id: string;
          converted_order_id?: string | null;
          created_at?: string;
          customer_name: string;
          expires_at?: string;
          id?: string;
          last_recovery_at?: string | null;
          phone_number: string;
          public_token?: string;
          recovery_attempts?: number;
          recovery_due_at: string;
          status?: string;
          subtotal: number;
          updated_at?: string;
        };
        Update: {
          cart?: Json;
          client_token?: string | null;
          company_id?: string;
          converted_order_id?: string | null;
          created_at?: string;
          customer_name?: string;
          expires_at?: string;
          id?: string;
          last_recovery_at?: string | null;
          phone_number?: string;
          public_token?: string;
          recovery_attempts?: number;
          recovery_due_at?: string;
          status?: string;
          subtotal?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "abandoned_cart_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "abandoned_cart_converted_order_id_fkey";
            columns: ["converted_order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
      app_config: {
        Row: {
          ai_ordering_enabled: boolean;
          ai_ordering_max_turns: number;
          ai_ordering_model: string;
          ai_ordering_prompt: string;
          app_name: string | null;
          created_at: string;
          id: string;
          singleton: boolean;
          super_admin_emails: string[];
          system_settings: Json | null;
          updated_at: string;
        };
        Insert: {
          ai_ordering_enabled?: boolean;
          ai_ordering_max_turns?: number;
          ai_ordering_model?: string;
          ai_ordering_prompt?: string;
          app_name?: string | null;
          created_at?: string;
          id?: string;
          singleton?: boolean;
          super_admin_emails?: string[];
          system_settings?: Json | null;
          updated_at?: string;
        };
        Update: {
          ai_ordering_enabled?: boolean;
          ai_ordering_max_turns?: number;
          ai_ordering_model?: string;
          ai_ordering_prompt?: string;
          app_name?: string | null;
          created_at?: string;
          id?: string;
          singleton?: boolean;
          super_admin_emails?: string[];
          system_settings?: Json | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      cash_movement: {
        Row: {
          amount: number;
          cash_session_id: string;
          company_id: string;
          created_at: string;
          created_by: string | null;
          description: string;
          direction: string;
          id: string;
          movement_type: string;
          payment_method: string | null;
          reference_order_id: string | null;
        };
        Insert: {
          amount: number;
          cash_session_id: string;
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          description: string;
          direction: string;
          id?: string;
          movement_type: string;
          payment_method?: string | null;
          reference_order_id?: string | null;
        };
        Update: {
          amount?: number;
          cash_session_id?: string;
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          description?: string;
          direction?: string;
          id?: string;
          movement_type?: string;
          payment_method?: string | null;
          reference_order_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cash_movement_cash_session_id_fkey";
            columns: ["cash_session_id"];
            isOneToOne: false;
            referencedRelation: "cash_session";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_movement_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cash_movement_reference_order_id_fkey";
            columns: ["reference_order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
      cash_session: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          closing_notes: string | null;
          company_id: string;
          counted_amount: number | null;
          created_at: string;
          discrepancy: number | null;
          expected_amount: number | null;
          id: string;
          opened_at: string;
          opened_by: string | null;
          opening_amount: number;
          opening_notes: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          closed_at?: string | null;
          closed_by?: string | null;
          closing_notes?: string | null;
          company_id: string;
          counted_amount?: number | null;
          created_at?: string;
          discrepancy?: number | null;
          expected_amount?: number | null;
          id?: string;
          opened_at?: string;
          opened_by?: string | null;
          opening_amount?: number;
          opening_notes?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          closed_at?: string | null;
          closed_by?: string | null;
          closing_notes?: string | null;
          company_id?: string;
          counted_amount?: number | null;
          created_at?: string;
          discrepancy?: number | null;
          expected_amount?: number | null;
          id?: string;
          opened_at?: string;
          opened_by?: string | null;
          opening_amount?: number;
          opening_notes?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cash_session_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      company: {
        Row: {
          billing_cycle: string;
          billing_day: number;
          business_hours: Json | null;
          cnpj: string | null;
          cor_destaque: string;
          cor_primaria: string;
          cor_secundaria: string;
          created_at: string;
          delivery_fee: number;
          descricao_curta: string | null;
          email: string | null;
          endereco: Json | null;
          id: string;
          logo_url: string | null;
          menu_banner_text: string | null;
          menu_banner_url: string | null;
          min_order: number;
          monthly_order_limit: number;
          name: string;
          operation_settings: Json;
          orders_unlimited: boolean;
          overage_allowed: boolean;
          payment_methods: Json;
          plan_notes: string | null;
          plano: Database["public"]["Enums"]["plan_tier"];
          satisfaction_enabled: boolean;
          service_modes: Json;
          slug: string;
          status: Database["public"]["Enums"]["company_status"];
          telefone: string | null;
          timezone: string;
          trial_ate: string;
          ultimo_acesso: string | null;
          updated_at: string;
          valor_mensal: number;
          whatsapp: string | null;
        };
        Insert: {
          billing_cycle?: string;
          billing_day?: number;
          business_hours?: Json | null;
          cnpj?: string | null;
          cor_destaque?: string;
          cor_primaria?: string;
          cor_secundaria?: string;
          created_at?: string;
          delivery_fee?: number;
          descricao_curta?: string | null;
          email?: string | null;
          endereco?: Json | null;
          id?: string;
          logo_url?: string | null;
          menu_banner_text?: string | null;
          menu_banner_url?: string | null;
          min_order?: number;
          monthly_order_limit?: number;
          name: string;
          operation_settings?: Json;
          orders_unlimited?: boolean;
          overage_allowed?: boolean;
          payment_methods?: Json;
          plan_notes?: string | null;
          plano?: Database["public"]["Enums"]["plan_tier"];
          satisfaction_enabled?: boolean;
          service_modes?: Json;
          slug: string;
          status?: Database["public"]["Enums"]["company_status"];
          telefone?: string | null;
          timezone?: string;
          trial_ate?: string;
          ultimo_acesso?: string | null;
          updated_at?: string;
          valor_mensal?: number;
          whatsapp?: string | null;
        };
        Update: {
          billing_cycle?: string;
          billing_day?: number;
          business_hours?: Json | null;
          cnpj?: string | null;
          cor_destaque?: string;
          cor_primaria?: string;
          cor_secundaria?: string;
          created_at?: string;
          delivery_fee?: number;
          descricao_curta?: string | null;
          email?: string | null;
          endereco?: Json | null;
          id?: string;
          logo_url?: string | null;
          menu_banner_text?: string | null;
          menu_banner_url?: string | null;
          min_order?: number;
          monthly_order_limit?: number;
          name?: string;
          operation_settings?: Json;
          orders_unlimited?: boolean;
          overage_allowed?: boolean;
          payment_methods?: Json;
          plan_notes?: string | null;
          plano?: Database["public"]["Enums"]["plan_tier"];
          satisfaction_enabled?: boolean;
          service_modes?: Json;
          slug?: string;
          status?: Database["public"]["Enums"]["company_status"];
          telefone?: string | null;
          timezone?: string;
          trial_ate?: string;
          ultimo_acesso?: string | null;
          updated_at?: string;
          valor_mensal?: number;
          whatsapp?: string | null;
        };
        Relationships: [];
      };
      company_user: {
        Row: {
          ativo: boolean;
          company_id: string;
          created_at: string;
          email: string;
          id: string;
          nome: string | null;
          role: Database["public"]["Enums"]["app_role"];
          ultimo_login: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          ativo?: boolean;
          company_id: string;
          created_at?: string;
          email: string;
          id?: string;
          nome?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          ultimo_login?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          ativo?: boolean;
          company_id?: string;
          created_at?: string;
          email?: string;
          id?: string;
          nome?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          ultimo_login?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "company_user_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      coupon: {
        Row: {
          active: boolean;
          code: string;
          company_id: string;
          created_at: string;
          discount_type: string;
          discount_value: number;
          ends_at: string | null;
          id: string;
          max_uses: number | null;
          min_order: number;
          name: string;
          starts_at: string | null;
          updated_at: string;
          uses_count: number;
        };
        Insert: {
          active?: boolean;
          code: string;
          company_id: string;
          created_at?: string;
          discount_type?: string;
          discount_value: number;
          ends_at?: string | null;
          id?: string;
          max_uses?: number | null;
          min_order?: number;
          name: string;
          starts_at?: string | null;
          updated_at?: string;
          uses_count?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          company_id?: string;
          created_at?: string;
          discount_type?: string;
          discount_value?: number;
          ends_at?: string | null;
          id?: string;
          max_uses?: number | null;
          min_order?: number;
          name?: string;
          starts_at?: string | null;
          updated_at?: string;
          uses_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "coupon_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      customer: {
        Row: {
          address: Json | null;
          birth_date: string | null;
          company_id: string;
          created_at: string;
          email: string | null;
          id: string;
          last_order_at: string | null;
          marketing_opt_in: boolean;
          name: string;
          notes: string | null;
          phone: string;
          status: string;
          tags: string[];
          total_orders: number;
          total_spent: number;
          updated_at: string;
        };
        Insert: {
          address?: Json | null;
          birth_date?: string | null;
          company_id: string;
          created_at?: string;
          email?: string | null;
          id?: string;
          last_order_at?: string | null;
          marketing_opt_in?: boolean;
          name: string;
          notes?: string | null;
          phone: string;
          status?: string;
          tags?: string[];
          total_orders?: number;
          total_spent?: number;
          updated_at?: string;
        };
        Update: {
          address?: Json | null;
          birth_date?: string | null;
          company_id?: string;
          created_at?: string;
          email?: string | null;
          id?: string;
          last_order_at?: string | null;
          marketing_opt_in?: boolean;
          name?: string;
          notes?: string | null;
          phone?: string;
          status?: string;
          tags?: string[];
          total_orders?: number;
          total_spent?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "customer_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      customer_wallet_ledger: {
        Row: {
          amount: number;
          company_id: string;
          created_at: string;
          customer_id: string;
          description: string;
          entry_type: string;
          id: string;
          order_id: string | null;
        };
        Insert: {
          amount: number;
          company_id: string;
          created_at?: string;
          customer_id: string;
          description: string;
          entry_type: string;
          id?: string;
          order_id?: string | null;
        };
        Update: {
          amount?: number;
          company_id?: string;
          created_at?: string;
          customer_id?: string;
          description?: string;
          entry_type?: string;
          id?: string;
          order_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "customer_wallet_ledger_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_wallet_ledger_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customer";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "customer_wallet_ledger_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
      delivery_zone: {
        Row: {
          active: boolean;
          center_latitude: number | null;
          center_longitude: number | null;
          city: string | null;
          company_id: string;
          created_at: string;
          delivery_fee: number | null;
          eta_minutes: number;
          id: string;
          min_order: number | null;
          name: string;
          polygon: Json | null;
          postal_codes: string[];
          radius_km: number | null;
          region: string | null;
          sort_order: number;
          updated_at: string;
          zone_type: string;
        };
        Insert: {
          active?: boolean;
          center_latitude?: number | null;
          center_longitude?: number | null;
          city?: string | null;
          company_id: string;
          created_at?: string;
          delivery_fee?: number | null;
          eta_minutes?: number;
          id?: string;
          min_order?: number | null;
          name: string;
          polygon?: Json | null;
          postal_codes?: string[];
          radius_km?: number | null;
          region?: string | null;
          sort_order?: number;
          updated_at?: string;
          zone_type?: string;
        };
        Update: {
          active?: boolean;
          center_latitude?: number | null;
          center_longitude?: number | null;
          city?: string | null;
          company_id?: string;
          created_at?: string;
          delivery_fee?: number | null;
          eta_minutes?: number;
          id?: string;
          min_order?: number | null;
          name?: string;
          polygon?: Json | null;
          postal_codes?: string[];
          radius_km?: number | null;
          region?: string | null;
          sort_order?: number;
          updated_at?: string;
          zone_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: "delivery_zone_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      dining_area: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dining_area_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      dining_session: {
        Row: {
          attendant_name: string | null;
          closed_at: string | null;
          closed_by: string | null;
          company_id: string;
          created_at: string;
          customer_name: string | null;
          guest_count: number;
          id: string;
          opened_at: string;
          opened_by: string | null;
          status: string;
          table_id: string;
          updated_at: string;
        };
        Insert: {
          attendant_name?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          company_id: string;
          created_at?: string;
          customer_name?: string | null;
          guest_count?: number;
          id?: string;
          opened_at?: string;
          opened_by?: string | null;
          status?: string;
          table_id: string;
          updated_at?: string;
        };
        Update: {
          attendant_name?: string | null;
          closed_at?: string | null;
          closed_by?: string | null;
          company_id?: string;
          created_at?: string;
          customer_name?: string | null;
          guest_count?: number;
          id?: string;
          opened_at?: string;
          opened_by?: string | null;
          status?: string;
          table_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dining_session_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dining_session_table_id_fkey";
            columns: ["table_id"];
            isOneToOne: false;
            referencedRelation: "dining_table";
            referencedColumns: ["id"];
          },
        ];
      };
      dining_table: {
        Row: {
          active: boolean;
          area_id: string | null;
          capacity: number;
          company_id: string;
          created_at: string;
          id: string;
          name: string;
          qr_token: string;
          sort_order: number;
          status: string;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          area_id?: string | null;
          capacity?: number;
          company_id: string;
          created_at?: string;
          id?: string;
          name: string;
          qr_token?: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          area_id?: string | null;
          capacity?: number;
          company_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
          qr_token?: string;
          sort_order?: number;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "dining_table_area_id_fkey";
            columns: ["area_id"];
            isOneToOne: false;
            referencedRelation: "dining_area";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "dining_table_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      external_channel_connection: {
        Row: {
          company_id: string;
          connected_at: string | null;
          created_at: string;
          credential_verified_at: string | null;
          first_order_at: string | null;
          id: string;
          last_error: string | null;
          last_event_at: string | null;
          last_sync_at: string | null;
          merchant_id: string | null;
          merchant_name: string | null;
          merchant_status: Json | null;
          provider: string;
          status: string;
          updated_at: string;
          webhook_validation_key: string;
          webhook_verified_at: string | null;
        };
        Insert: {
          company_id: string;
          connected_at?: string | null;
          created_at?: string;
          credential_verified_at?: string | null;
          first_order_at?: string | null;
          id?: string;
          last_error?: string | null;
          last_event_at?: string | null;
          last_sync_at?: string | null;
          merchant_id?: string | null;
          merchant_name?: string | null;
          merchant_status?: Json | null;
          provider: string;
          status?: string;
          updated_at?: string;
          webhook_validation_key?: string;
          webhook_verified_at?: string | null;
        };
        Update: {
          company_id?: string;
          connected_at?: string | null;
          created_at?: string;
          credential_verified_at?: string | null;
          first_order_at?: string | null;
          id?: string;
          last_error?: string | null;
          last_event_at?: string | null;
          last_sync_at?: string | null;
          merchant_id?: string | null;
          merchant_name?: string | null;
          merchant_status?: Json | null;
          provider?: string;
          status?: string;
          updated_at?: string;
          webhook_validation_key?: string;
          webhook_verified_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "external_channel_connection_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      external_order_event: {
        Row: {
          attempt_count: number;
          company_id: string;
          created_at: string;
          dead_lettered_at: string | null;
          event_code: string;
          event_created_at: string | null;
          id: string;
          last_attempt_at: string | null;
          next_attempt_at: string | null;
          payload: Json;
          processed_at: string | null;
          processing_error: string | null;
          provider: string;
          provider_event_id: string;
          provider_order_id: string | null;
        };
        Insert: {
          attempt_count?: number;
          company_id: string;
          created_at?: string;
          dead_lettered_at?: string | null;
          event_code: string;
          event_created_at?: string | null;
          id?: string;
          last_attempt_at?: string | null;
          next_attempt_at?: string | null;
          payload: Json;
          processed_at?: string | null;
          processing_error?: string | null;
          provider: string;
          provider_event_id: string;
          provider_order_id?: string | null;
        };
        Update: {
          attempt_count?: number;
          company_id?: string;
          created_at?: string;
          dead_lettered_at?: string | null;
          event_code?: string;
          event_created_at?: string | null;
          id?: string;
          last_attempt_at?: string | null;
          next_attempt_at?: string | null;
          payload?: Json;
          processed_at?: string | null;
          processing_error?: string | null;
          provider?: string;
          provider_event_id?: string;
          provider_order_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "external_order_event_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      external_product_map: {
        Row: {
          company_id: string;
          created_at: string;
          external_product_id: string;
          id: string;
          menu_item_id: string;
          provider: string;
        };
        Insert: {
          company_id: string;
          created_at?: string;
          external_product_id: string;
          id?: string;
          menu_item_id: string;
          provider: string;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          external_product_id?: string;
          id?: string;
          menu_item_id?: string;
          provider?: string;
        };
        Relationships: [
          {
            foreignKeyName: "external_product_map_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "external_product_map_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
        ];
      };
      financial_entry: {
        Row: {
          amount: number;
          category: string | null;
          company_id: string;
          created_at: string;
          date: string;
          description: string | null;
          due_date: string | null;
          id: string;
          notes: string | null;
          paid_at: string | null;
          payment_method: string | null;
          reference_order_id: string | null;
          status: string;
          supplier_id: string | null;
          type: string;
          updated_at: string;
        };
        Insert: {
          amount: number;
          category?: string | null;
          company_id: string;
          created_at?: string;
          date?: string;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          payment_method?: string | null;
          reference_order_id?: string | null;
          status?: string;
          supplier_id?: string | null;
          type?: string;
          updated_at?: string;
        };
        Update: {
          amount?: number;
          category?: string | null;
          company_id?: string;
          created_at?: string;
          date?: string;
          description?: string | null;
          due_date?: string | null;
          id?: string;
          notes?: string | null;
          paid_at?: string | null;
          payment_method?: string | null;
          reference_order_id?: string | null;
          status?: string;
          supplier_id?: string | null;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "financial_entry_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entry_reference_order_id_fkey";
            columns: ["reference_order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "financial_entry_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "supplier";
            referencedColumns: ["id"];
          },
        ];
      };
      inventory_movement: {
        Row: {
          company_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          menu_item_id: string;
          movement_type: string;
          new_quantity: number;
          notes: string | null;
          previous_quantity: number;
          quantity: number;
          reason: string;
          supplier_id: string | null;
          unit_cost: number | null;
        };
        Insert: {
          company_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          menu_item_id: string;
          movement_type: string;
          new_quantity: number;
          notes?: string | null;
          previous_quantity: number;
          quantity: number;
          reason: string;
          supplier_id?: string | null;
          unit_cost?: number | null;
        };
        Update: {
          company_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          menu_item_id?: string;
          movement_type?: string;
          new_quantity?: number;
          notes?: string | null;
          previous_quantity?: number;
          quantity?: number;
          reason?: string;
          supplier_id?: string | null;
          unit_cost?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "inventory_movement_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movement_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "inventory_movement_supplier_id_fkey";
            columns: ["supplier_id"];
            isOneToOne: false;
            referencedRelation: "supplier";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_category: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          id: string;
          image_url: string | null;
          name: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          name: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          name?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_category_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_item: {
        Row: {
          available: boolean;
          category_id: string | null;
          combo_components: Json;
          company_id: string;
          cost_price: number;
          created_at: string;
          description: string | null;
          dietary_tags: string[];
          featured: boolean;
          id: string;
          image_url: string | null;
          is_combo: boolean;
          low_stock_threshold: number;
          name: string;
          original_price: number | null;
          prep_time_minutes: number;
          price: number;
          product_type: string;
          promotion_label: string | null;
          publication_status: string;
          sku: string | null;
          sort_order: number;
          stock_quantity: number;
          track_stock: boolean;
          updated_at: string;
        };
        Insert: {
          available?: boolean;
          category_id?: string | null;
          combo_components?: Json;
          company_id: string;
          cost_price?: number;
          created_at?: string;
          description?: string | null;
          dietary_tags?: string[];
          featured?: boolean;
          id?: string;
          image_url?: string | null;
          is_combo?: boolean;
          low_stock_threshold?: number;
          name: string;
          original_price?: number | null;
          prep_time_minutes?: number;
          price?: number;
          product_type?: string;
          promotion_label?: string | null;
          publication_status?: string;
          sku?: string | null;
          sort_order?: number;
          stock_quantity?: number;
          track_stock?: boolean;
          updated_at?: string;
        };
        Update: {
          available?: boolean;
          category_id?: string | null;
          combo_components?: Json;
          company_id?: string;
          cost_price?: number;
          created_at?: string;
          description?: string | null;
          dietary_tags?: string[];
          featured?: boolean;
          id?: string;
          image_url?: string | null;
          is_combo?: boolean;
          low_stock_threshold?: number;
          name?: string;
          original_price?: number | null;
          prep_time_minutes?: number;
          price?: number;
          product_type?: string;
          promotion_label?: string | null;
          publication_status?: string;
          sku?: string | null;
          sort_order?: number;
          stock_quantity?: number;
          track_stock?: boolean;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_item_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "menu_category";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_item_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_item_extra: {
        Row: {
          created_at: string;
          id: string;
          max_qty: number;
          menu_item_id: string;
          name: string;
          price: number;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          max_qty?: number;
          menu_item_id: string;
          name: string;
          price?: number;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          max_qty?: number;
          menu_item_id?: string;
          name?: string;
          price?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_item_extra_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_item_option_group: {
        Row: {
          created_at: string;
          menu_item_id: string;
          option_group_id: string;
          sort_order: number;
        };
        Insert: {
          created_at?: string;
          menu_item_id: string;
          option_group_id: string;
          sort_order?: number;
        };
        Update: {
          created_at?: string;
          menu_item_id?: string;
          option_group_id?: string;
          sort_order?: number;
        };
        Relationships: [
          {
            foreignKeyName: "menu_item_option_group_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "menu_item_option_group_option_group_id_fkey";
            columns: ["option_group_id"];
            isOneToOne: false;
            referencedRelation: "menu_option_group";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_option_group: {
        Row: {
          active: boolean;
          company_id: string;
          created_at: string;
          description: string | null;
          group_kind: string;
          id: string;
          max_choices: number;
          min_choices: number;
          name: string;
          pricing_strategy: string;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          company_id: string;
          created_at?: string;
          description?: string | null;
          group_kind?: string;
          id?: string;
          max_choices?: number;
          min_choices?: number;
          name: string;
          pricing_strategy?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          created_at?: string;
          description?: string | null;
          group_kind?: string;
          id?: string;
          max_choices?: number;
          min_choices?: number;
          name?: string;
          pricing_strategy?: string;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_option_group_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      menu_option_value: {
        Row: {
          available: boolean;
          cost_delta: number;
          created_at: string;
          group_id: string;
          id: string;
          max_qty: number;
          name: string;
          price_delta: number;
          sku: string | null;
          sort_order: number;
          updated_at: string;
        };
        Insert: {
          available?: boolean;
          cost_delta?: number;
          created_at?: string;
          group_id: string;
          id?: string;
          max_qty?: number;
          name: string;
          price_delta?: number;
          sku?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Update: {
          available?: boolean;
          cost_delta?: number;
          created_at?: string;
          group_id?: string;
          id?: string;
          max_qty?: number;
          name?: string;
          price_delta?: number;
          sku?: string | null;
          sort_order?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "menu_option_value_group_id_fkey";
            columns: ["group_id"];
            isOneToOne: false;
            referencedRelation: "menu_option_group";
            referencedColumns: ["id"];
          },
        ];
      };
      order: {
        Row: {
          accepted_at: string | null;
          attendant_name: string | null;
          cancelled_at: string | null;
          cashback_earned: number;
          cashback_redeemed: number;
          client_token: string | null;
          company_id: string;
          coupon_code: string | null;
          created_at: string;
          customer_address: Json | null;
          customer_id: string | null;
          customer_name: string;
          customer_phone: string;
          delivered_at: string | null;
          delivery_distance_km: number | null;
          delivery_fee: number;
          delivery_latitude: number | null;
          delivery_longitude: number | null;
          delivery_zone_id: string | null;
          dining_session_id: string | null;
          dining_table_id: string | null;
          discount: number;
          dispatched_at: string | null;
          eta_minutes: number | null;
          external_order_id: string | null;
          external_payload: Json | null;
          guest_count: number | null;
          id: string;
          inventory_reserved_at: string | null;
          notes: string | null;
          payment_change_for: number | null;
          payment_method: string | null;
          payment_notes: string | null;
          payment_received_at: string | null;
          payment_received_by: string | null;
          payment_status: string;
          preparation_started_at: string | null;
          pricing_version: number;
          promotion_discount: number;
          ready_at: string | null;
          rider_id: string | null;
          scheduled_for: string | null;
          service_label: string | null;
          source: string;
          status: Database["public"]["Enums"]["order_status"];
          subtotal: number;
          total: number;
          type: string;
          updated_at: string;
          whatsapp_last_notified_at: string | null;
          whatsapp_last_notified_status: string | null;
          whatsapp_opt_in: boolean;
          whatsapp_opt_in_at: string | null;
        };
        Insert: {
          accepted_at?: string | null;
          attendant_name?: string | null;
          cancelled_at?: string | null;
          cashback_earned?: number;
          cashback_redeemed?: number;
          client_token?: string | null;
          company_id: string;
          coupon_code?: string | null;
          created_at?: string;
          customer_address?: Json | null;
          customer_id?: string | null;
          customer_name: string;
          customer_phone: string;
          delivered_at?: string | null;
          delivery_distance_km?: number | null;
          delivery_fee?: number;
          delivery_latitude?: number | null;
          delivery_longitude?: number | null;
          delivery_zone_id?: string | null;
          dining_session_id?: string | null;
          dining_table_id?: string | null;
          discount?: number;
          dispatched_at?: string | null;
          eta_minutes?: number | null;
          external_order_id?: string | null;
          external_payload?: Json | null;
          guest_count?: number | null;
          id?: string;
          inventory_reserved_at?: string | null;
          notes?: string | null;
          payment_change_for?: number | null;
          payment_method?: string | null;
          payment_notes?: string | null;
          payment_received_at?: string | null;
          payment_received_by?: string | null;
          payment_status?: string;
          preparation_started_at?: string | null;
          pricing_version?: number;
          promotion_discount?: number;
          ready_at?: string | null;
          rider_id?: string | null;
          scheduled_for?: string | null;
          service_label?: string | null;
          source?: string;
          status?: Database["public"]["Enums"]["order_status"];
          subtotal?: number;
          total?: number;
          type?: string;
          updated_at?: string;
          whatsapp_last_notified_at?: string | null;
          whatsapp_last_notified_status?: string | null;
          whatsapp_opt_in?: boolean;
          whatsapp_opt_in_at?: string | null;
        };
        Update: {
          accepted_at?: string | null;
          attendant_name?: string | null;
          cancelled_at?: string | null;
          cashback_earned?: number;
          cashback_redeemed?: number;
          client_token?: string | null;
          company_id?: string;
          coupon_code?: string | null;
          created_at?: string;
          customer_address?: Json | null;
          customer_id?: string | null;
          customer_name?: string;
          customer_phone?: string;
          delivered_at?: string | null;
          delivery_distance_km?: number | null;
          delivery_fee?: number;
          delivery_latitude?: number | null;
          delivery_longitude?: number | null;
          delivery_zone_id?: string | null;
          dining_session_id?: string | null;
          dining_table_id?: string | null;
          discount?: number;
          dispatched_at?: string | null;
          eta_minutes?: number | null;
          external_order_id?: string | null;
          external_payload?: Json | null;
          guest_count?: number | null;
          id?: string;
          inventory_reserved_at?: string | null;
          notes?: string | null;
          payment_change_for?: number | null;
          payment_method?: string | null;
          payment_notes?: string | null;
          payment_received_at?: string | null;
          payment_received_by?: string | null;
          payment_status?: string;
          preparation_started_at?: string | null;
          pricing_version?: number;
          promotion_discount?: number;
          ready_at?: string | null;
          rider_id?: string | null;
          scheduled_for?: string | null;
          service_label?: string | null;
          source?: string;
          status?: Database["public"]["Enums"]["order_status"];
          subtotal?: number;
          total?: number;
          type?: string;
          updated_at?: string;
          whatsapp_last_notified_at?: string | null;
          whatsapp_last_notified_status?: string | null;
          whatsapp_opt_in?: boolean;
          whatsapp_opt_in_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "order_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_customer_id_fkey";
            columns: ["customer_id"];
            isOneToOne: false;
            referencedRelation: "customer";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_delivery_zone_id_fkey";
            columns: ["delivery_zone_id"];
            isOneToOne: false;
            referencedRelation: "delivery_zone";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_dining_session_id_fkey";
            columns: ["dining_session_id"];
            isOneToOne: false;
            referencedRelation: "dining_session";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_dining_table_id_fkey";
            columns: ["dining_table_id"];
            isOneToOne: false;
            referencedRelation: "dining_table";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_rider_id_fkey";
            columns: ["rider_id"];
            isOneToOne: false;
            referencedRelation: "rider";
            referencedColumns: ["id"];
          },
        ];
      };
      order_feedback: {
        Row: {
          comment: string | null;
          company_id: string;
          created_at: string;
          id: string;
          order_id: string;
          rating: number;
          source: string;
          would_order_again: boolean;
        };
        Insert: {
          comment?: string | null;
          company_id: string;
          created_at?: string;
          id?: string;
          order_id: string;
          rating: number;
          source?: string;
          would_order_again?: boolean;
        };
        Update: {
          comment?: string | null;
          company_id?: string;
          created_at?: string;
          id?: string;
          order_id?: string;
          rating?: number;
          source?: string;
          would_order_again?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "order_feedback_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_feedback_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: true;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
      order_item: {
        Row: {
          created_at: string;
          extras: Json | null;
          id: string;
          menu_item_id: string | null;
          name: string;
          notes: string | null;
          order_id: string;
          qty: number;
          total: number;
          unit_price: number;
        };
        Insert: {
          created_at?: string;
          extras?: Json | null;
          id?: string;
          menu_item_id?: string | null;
          name: string;
          notes?: string | null;
          order_id: string;
          qty?: number;
          total: number;
          unit_price: number;
        };
        Update: {
          created_at?: string;
          extras?: Json | null;
          id?: string;
          menu_item_id?: string | null;
          name?: string;
          notes?: string | null;
          order_id?: string;
          qty?: number;
          total?: number;
          unit_price?: number;
        };
        Relationships: [
          {
            foreignKeyName: "order_item_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "order_item_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          email: string;
          full_name: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          email: string;
          full_name?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string;
          full_name?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      promotion_campaign: {
        Row: {
          active: boolean;
          buy_quantity: number | null;
          cashback_percent: number | null;
          company_id: string;
          created_at: string;
          daily_end: string | null;
          daily_start: string | null;
          ends_at: string | null;
          id: string;
          menu_item_id: string | null;
          name: string;
          promotion_type: string;
          promotional_price: number | null;
          reward_menu_item_id: string | null;
          reward_quantity: number | null;
          starts_at: string | null;
          updated_at: string;
          weekdays: number[];
        };
        Insert: {
          active?: boolean;
          buy_quantity?: number | null;
          cashback_percent?: number | null;
          company_id: string;
          created_at?: string;
          daily_end?: string | null;
          daily_start?: string | null;
          ends_at?: string | null;
          id?: string;
          menu_item_id?: string | null;
          name: string;
          promotion_type: string;
          promotional_price?: number | null;
          reward_menu_item_id?: string | null;
          reward_quantity?: number | null;
          starts_at?: string | null;
          updated_at?: string;
          weekdays?: number[];
        };
        Update: {
          active?: boolean;
          buy_quantity?: number | null;
          cashback_percent?: number | null;
          company_id?: string;
          created_at?: string;
          daily_end?: string | null;
          daily_start?: string | null;
          ends_at?: string | null;
          id?: string;
          menu_item_id?: string | null;
          name?: string;
          promotion_type?: string;
          promotional_price?: number | null;
          reward_menu_item_id?: string | null;
          reward_quantity?: number | null;
          starts_at?: string | null;
          updated_at?: string;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "promotion_campaign_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotion_campaign_menu_item_id_fkey";
            columns: ["menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "promotion_campaign_reward_menu_item_id_fkey";
            columns: ["reward_menu_item_id"];
            isOneToOne: false;
            referencedRelation: "menu_item";
            referencedColumns: ["id"];
          },
        ];
      };
      public_api_rate_limit: {
        Row: {
          hits: number;
          key_hash: string;
          scope: string;
          window_started_at: string;
        };
        Insert: {
          hits?: number;
          key_hash: string;
          scope: string;
          window_started_at?: string;
        };
        Update: {
          hits?: number;
          key_hash?: string;
          scope?: string;
          window_started_at?: string;
        };
        Relationships: [];
      };
      rider: {
        Row: {
          active: boolean;
          availability: string;
          commission_pct: number;
          company_id: string;
          created_at: string;
          fee_type: string;
          fee_value: number | null;
          id: string;
          name: string;
          notes: string | null;
          phone: string;
          plate: string | null;
          updated_at: string;
          vehicle_type: string | null;
        };
        Insert: {
          active?: boolean;
          availability?: string;
          commission_pct?: number;
          company_id: string;
          created_at?: string;
          fee_type?: string;
          fee_value?: number | null;
          id?: string;
          name: string;
          notes?: string | null;
          phone: string;
          plate?: string | null;
          updated_at?: string;
          vehicle_type?: string | null;
        };
        Update: {
          active?: boolean;
          availability?: string;
          commission_pct?: number;
          company_id?: string;
          created_at?: string;
          fee_type?: string;
          fee_value?: number | null;
          id?: string;
          name?: string;
          notes?: string | null;
          phone?: string;
          plate?: string | null;
          updated_at?: string;
          vehicle_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "rider_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      supplier: {
        Row: {
          active: boolean;
          company_id: string;
          contact_name: string | null;
          created_at: string;
          document: string | null;
          email: string | null;
          id: string;
          name: string;
          notes: string | null;
          phone: string | null;
          updated_at: string;
        };
        Insert: {
          active?: boolean;
          company_id: string;
          contact_name?: string | null;
          created_at?: string;
          document?: string | null;
          email?: string | null;
          id?: string;
          name: string;
          notes?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          company_id?: string;
          contact_name?: string | null;
          created_at?: string;
          document?: string | null;
          email?: string | null;
          id?: string;
          name?: string;
          notes?: string | null;
          phone?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "supplier_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          company_id: string | null;
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          company_id?: string | null;
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          company_id?: string | null;
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_cart_session: {
        Row: {
          cart: Json;
          company_id: string;
          context: Json;
          created_at: string;
          customer_name: string | null;
          expires_at: string;
          id: string;
          last_message_at: string;
          phone_number: string;
          state: string;
          turn_count: number;
          updated_at: string;
        };
        Insert: {
          cart?: Json;
          company_id: string;
          context?: Json;
          created_at?: string;
          customer_name?: string | null;
          expires_at?: string;
          id?: string;
          last_message_at?: string;
          phone_number: string;
          state?: string;
          turn_count?: number;
          updated_at?: string;
        };
        Update: {
          cart?: Json;
          company_id?: string;
          context?: Json;
          created_at?: string;
          customer_name?: string | null;
          expires_at?: string;
          id?: string;
          last_message_at?: string;
          phone_number?: string;
          state?: string;
          turn_count?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_cart_session_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_contact_state: {
        Row: {
          assigned_to: string | null;
          company_id: string;
          contact_name: string | null;
          contact_notes: string | null;
          conversation_status: string;
          created_at: string;
          human_handoff: boolean;
          id: string;
          last_inbound_at: string | null;
          last_message_at: string | null;
          last_outbound_at: string | null;
          opted_out: boolean;
          phone_number: string;
          tags: string[];
          transactional_opt_in: boolean;
          unread_count: number;
          updated_at: string;
        };
        Insert: {
          assigned_to?: string | null;
          company_id: string;
          contact_name?: string | null;
          contact_notes?: string | null;
          conversation_status?: string;
          created_at?: string;
          human_handoff?: boolean;
          id?: string;
          last_inbound_at?: string | null;
          last_message_at?: string | null;
          last_outbound_at?: string | null;
          opted_out?: boolean;
          phone_number: string;
          tags?: string[];
          transactional_opt_in?: boolean;
          unread_count?: number;
          updated_at?: string;
        };
        Update: {
          assigned_to?: string | null;
          company_id?: string;
          contact_name?: string | null;
          contact_notes?: string | null;
          conversation_status?: string;
          created_at?: string;
          human_handoff?: boolean;
          id?: string;
          last_inbound_at?: string | null;
          last_message_at?: string | null;
          last_outbound_at?: string | null;
          opted_out?: boolean;
          phone_number?: string;
          tags?: string[];
          transactional_opt_in?: boolean;
          unread_count?: number;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_contact_state_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_instances: {
        Row: {
          ai_ordering_enabled: boolean;
          auto_reply_enabled: boolean;
          company_id: string;
          connected_by: string | null;
          created_at: string;
          id: string;
          instance_name: string;
          last_connected_at: string | null;
          phone_number: string | null;
          recovery_delay_minutes: number;
          recovery_enabled: boolean;
          recovery_message: string;
          status: string;
          status_notifications_enabled: boolean;
          status_templates: Json;
          updated_at: string;
          webhook_configured_at: string | null;
          webhook_token: string;
          welcome_message: string | null;
        };
        Insert: {
          ai_ordering_enabled?: boolean;
          auto_reply_enabled?: boolean;
          company_id: string;
          connected_by?: string | null;
          created_at?: string;
          id?: string;
          instance_name: string;
          last_connected_at?: string | null;
          phone_number?: string | null;
          recovery_delay_minutes?: number;
          recovery_enabled?: boolean;
          recovery_message?: string;
          status?: string;
          status_notifications_enabled?: boolean;
          status_templates?: Json;
          updated_at?: string;
          webhook_configured_at?: string | null;
          webhook_token?: string;
          welcome_message?: string | null;
        };
        Update: {
          ai_ordering_enabled?: boolean;
          auto_reply_enabled?: boolean;
          company_id?: string;
          connected_by?: string | null;
          created_at?: string;
          id?: string;
          instance_name?: string;
          last_connected_at?: string | null;
          phone_number?: string | null;
          recovery_delay_minutes?: number;
          recovery_enabled?: boolean;
          recovery_message?: string;
          status?: string;
          status_notifications_enabled?: boolean;
          status_templates?: Json;
          updated_at?: string;
          webhook_configured_at?: string | null;
          webhook_token?: string;
          welcome_message?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_instances_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: true;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_message: {
        Row: {
          author: string;
          body: string;
          company_id: string;
          contact_name: string | null;
          created_at: string;
          delivered_at: string | null;
          delivery_status: string;
          direction: string;
          failed_at: string | null;
          failure_reason: string | null;
          id: string;
          order_id: string | null;
          phone_number: string;
          provider_message_id: string | null;
          read_at: string | null;
          sent_at: string | null;
        };
        Insert: {
          author?: string;
          body: string;
          company_id: string;
          contact_name?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          delivery_status?: string;
          direction: string;
          failed_at?: string | null;
          failure_reason?: string | null;
          id?: string;
          order_id?: string | null;
          phone_number: string;
          provider_message_id?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
        };
        Update: {
          author?: string;
          body?: string;
          company_id?: string;
          contact_name?: string | null;
          created_at?: string;
          delivered_at?: string | null;
          delivery_status?: string;
          direction?: string;
          failed_at?: string | null;
          failure_reason?: string | null;
          id?: string;
          order_id?: string | null;
          phone_number?: string;
          provider_message_id?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_message_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "whatsapp_message_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
      whatsapp_order_notification: {
        Row: {
          attempts: number;
          company_id: string;
          created_at: string;
          delivered_at: string | null;
          id: string;
          last_error: string | null;
          message_id: string | null;
          order_id: string;
          order_status: string;
          phone_number: string;
          provider_message_id: string | null;
          read_at: string | null;
          sent_at: string | null;
          status: string;
          updated_at: string;
        };
        Insert: {
          attempts?: number;
          company_id: string;
          created_at?: string;
          delivered_at?: string | null;
          id?: string;
          last_error?: string | null;
          message_id?: string | null;
          order_id: string;
          order_status: string;
          phone_number: string;
          provider_message_id?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Update: {
          attempts?: number;
          company_id?: string;
          created_at?: string;
          delivered_at?: string | null;
          id?: string;
          last_error?: string | null;
          message_id?: string | null;
          order_id?: string;
          order_status?: string;
          phone_number?: string;
          provider_message_id?: string | null;
          read_at?: string | null;
          sent_at?: string | null;
          status?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "whatsapp_order_notification_company_id_fkey";
            columns: ["company_id"];
            isOneToOne: false;
            referencedRelation: "company";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "whatsapp_order_notification_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "whatsapp_message";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "whatsapp_order_notification_order_id_fkey";
            columns: ["order_id"];
            isOneToOne: false;
            referencedRelation: "order";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      adjust_inventory_v1: {
        Args: {
          _menu_item_id: string;
          _new_quantity: number;
          _notes?: string;
          _reason: string;
          _supplier_id?: string;
          _unit_cost?: number;
        };
        Returns: string;
      };
      apply_delivery_v27_pricing_v1: {
        Args: { _order_id: string };
        Returns: string;
      };
      apply_order_inventory_delta_v1: {
        Args: {
          _company_id: string;
          _delta: number;
          _menu_item_id: string;
          _notes: string;
          _reason: string;
        };
        Returns: undefined;
      };
      close_cash_session_v1: {
        Args: {
          _cash_session_id: string;
          _counted_amount: number;
          _notes?: string;
        };
        Returns: string;
      };
      close_dining_session_v1: {
        Args: {
          _payment_method: string;
          _payment_notes?: string;
          _session_id: string;
        };
        Returns: undefined;
      };
      consume_public_rate_limit_v1: {
        Args: {
          _key_hash: string;
          _limit: number;
          _scope: string;
          _window_seconds: number;
        };
        Returns: boolean;
      };
      create_own_company_v1: {
        Args: {
          _cnpj?: string;
          _desired_slug: string;
          _logo_url?: string;
          _name: string;
          _phone?: string;
          _primary_color?: string;
        };
        Returns: {
          id: string;
          slug: string;
        }[];
      };
      create_public_order_v2: {
        Args: {
          _client_token: string;
          _coupon_code: string;
          _customer_address: string;
          _customer_name: string;
          _customer_phone: string;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_change_for: number;
          _payment_method: string;
          _scheduled_for: string;
          _slug: string;
        };
        Returns: string;
      };
      create_public_order_v3: {
        Args: {
          _client_token: string;
          _coupon_code: string;
          _customer_address: Json;
          _customer_name: string;
          _customer_phone: string;
          _delivery_zone_id: string;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_change_for: number;
          _payment_method: string;
          _scheduled_for: string;
          _slug: string;
        };
        Returns: string;
      };
      create_public_order_v4: {
        Args: {
          _client_token: string;
          _coupon_code: string;
          _customer_address: Json;
          _customer_name: string;
          _customer_phone: string;
          _delivery_zone_id: string;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_change_for: number;
          _payment_method: string;
          _scheduled_for: string;
          _slug: string;
        };
        Returns: string;
      };
      create_public_order_v5: {
        Args: {
          _client_token: string;
          _coupon_code: string;
          _customer_address: Json;
          _customer_name: string;
          _customer_phone: string;
          _delivery_distance_km: number;
          _delivery_latitude: number;
          _delivery_longitude: number;
          _delivery_zone_id: string;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_change_for: number;
          _payment_method: string;
          _scheduled_for: string;
          _slug: string;
          _source: string;
          _use_cashback: boolean;
          _whatsapp_opt_in: boolean;
        };
        Returns: string;
      };
      create_public_order_v6: {
        Args: {
          _client_token: string;
          _coupon_code: string;
          _customer_address: Json;
          _customer_name: string;
          _customer_phone: string;
          _delivery_distance_km: number;
          _delivery_latitude: number;
          _delivery_longitude: number;
          _delivery_zone_id: string;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_change_for: number;
          _payment_method: string;
          _scheduled_for: string;
          _slug: string;
          _source: string;
          _use_cashback: boolean;
          _whatsapp_opt_in: boolean;
        };
        Returns: string;
      };
      create_staff_order_v1: {
        Args: {
          _attendant_name: string;
          _customer_name: string;
          _customer_phone: string;
          _dining_table_id: string;
          _guest_count: number;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_method: string;
        };
        Returns: string;
      };
      create_staff_order_v2: {
        Args: {
          _attendant_name: string;
          _customer_name: string;
          _customer_phone: string;
          _dining_table_id: string;
          _guest_count: number;
          _lines: Json;
          _notes: string;
          _order_type: string;
          _payment_method: string;
        };
        Returns: string;
      };
      current_company_id: { Args: never; Returns: string };
      current_company_role: {
        Args: never;
        Returns: Database["public"]["Enums"]["app_role"];
      };
      delivery_distance_km_v1: {
        Args: { _lat1: number; _lat2: number; _lng1: number; _lng2: number };
        Returns: number;
      };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_super_admin: { Args: never; Returns: boolean };
      open_cash_session_v1: {
        Args: { _notes?: string; _opening_amount: number };
        Returns: string;
      };
      quote_delivery_radius_v1: {
        Args: { _latitude: number; _longitude: number; _slug: string };
        Returns: {
          delivery_fee: number;
          distance_km: number;
          eta_minutes: number;
          min_order: number;
          zone_id: string;
          zone_name: string;
        }[];
      };
      register_cash_movement_v1: {
        Args: {
          _amount: number;
          _cash_session_id: string;
          _description: string;
          _direction: string;
          _movement_type: string;
          _payment_method?: string;
        };
        Returns: string;
      };
      replace_unmapped_ifood_order_items_v1: {
        Args: { _items: Json; _order_id: string };
        Returns: boolean;
      };
      restaurant_open_at: {
        Args: { _hours: Json; _moment: string; _timezone: string };
        Returns: boolean;
      };
      sales_intelligence_v1: {
        Args: { _date_from: string; _date_to: string };
        Returns: Json;
      };
      save_menu_item_option_assignments_v1: {
        Args: { _group_ids: string[]; _menu_item_id: string };
        Returns: undefined;
      };
      save_menu_option_group_v1: {
        Args: {
          _active: boolean;
          _description: string;
          _group_id: string;
          _max_choices: number;
          _min_choices: number;
          _name: string;
          _values: Json;
        };
        Returns: string;
      };
      save_menu_option_group_v2: {
        Args: {
          _active: boolean;
          _description: string;
          _group_id: string;
          _group_kind: string;
          _max_choices: number;
          _min_choices: number;
          _name: string;
          _pricing_strategy: string;
          _values: Json;
        };
        Returns: string;
      };
    };
    Enums: {
      app_role: "super_admin" | "admin" | "garcom" | "cozinha" | "entregador" | "caixa" | "demo";
      company_status: "trial" | "active" | "inadimplente" | "suspended" | "inactive";
      order_status: "novo" | "preparo" | "pronto" | "saiu" | "entregue" | "cancelado";
      plan_tier: "starter" | "pro" | "enterprise";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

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
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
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
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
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
      app_role: ["super_admin", "admin", "garcom", "cozinha", "entregador", "caixa", "demo"],
      company_status: ["trial", "active", "inadimplente", "suspended", "inactive"],
      order_status: ["novo", "preparo", "pronto", "saiu", "entregue", "cancelado"],
      plan_tier: ["starter", "pro", "enterprise"],
    },
  },
} as const;
