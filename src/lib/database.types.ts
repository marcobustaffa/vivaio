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
      application_email_tokens: {
        Row: {
          application_id: string;
          consumed_at: string | null;
          created_at: string;
          email: string;
          expires_at: string;
          sent_at: string | null;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          consumed_at?: string | null;
          created_at?: string;
          email: string;
          expires_at?: string;
          sent_at?: string | null;
          token_hash: string;
        };
        Update: {
          application_id?: string;
          consumed_at?: string | null;
          created_at?: string;
          email?: string;
          expires_at?: string;
          sent_at?: string | null;
          token_hash?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'application_email_tokens_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: false;
            referencedRelation: 'member_applications';
            referencedColumns: ['id'];
          },
        ];
      };
      application_notion_pages: {
        Row: {
          application_id: string;
          notion_page_id: string;
          synced_at: string;
        };
        ComputedFields: never;
        Insert: {
          application_id: string;
          notion_page_id: string;
          synced_at?: string;
        };
        Update: {
          application_id?: string;
          notion_page_id?: string;
          synced_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'application_notion_pages_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: true;
            referencedRelation: 'member_applications';
            referencedColumns: ['id'];
          },
        ];
      };
      member_applications: {
        Row: {
          achievement: string;
          additional: string | null;
          availability: string;
          collaborators: string | null;
          email: string;
          email_verified_at: string | null;
          full_name: string;
          id: string;
          linkedin: string;
          location: string;
          location_other: string | null;
          phone: string;
          proposal: string;
          referral: string[];
          referral_context: string | null;
          referral_other: string | null;
          reviewed_at: string | null;
          status: string;
          submitted_at: string;
          updated_at: string;
          updates: boolean;
          work_examples: string;
        };
        ComputedFields: never;
        Insert: {
          achievement: string;
          additional?: string | null;
          availability: string;
          collaborators?: string | null;
          email: string;
          email_verified_at?: string | null;
          full_name: string;
          id?: string;
          linkedin: string;
          location: string;
          location_other?: string | null;
          phone: string;
          proposal: string;
          referral: string[];
          referral_context?: string | null;
          referral_other?: string | null;
          reviewed_at?: string | null;
          status?: string;
          submitted_at?: string;
          updated_at?: string;
          updates?: boolean;
          work_examples: string;
        };
        Update: {
          achievement?: string;
          additional?: string | null;
          availability?: string;
          collaborators?: string | null;
          email?: string;
          email_verified_at?: string | null;
          full_name?: string;
          id?: string;
          linkedin?: string;
          location?: string;
          location_other?: string | null;
          phone?: string;
          proposal?: string;
          referral?: string[];
          referral_context?: string | null;
          referral_other?: string | null;
          reviewed_at?: string | null;
          status?: string;
          submitted_at?: string;
          updated_at?: string;
          updates?: boolean;
          work_examples?: string;
        };
        Relationships: [];
      };
      newsletter_subscriptions: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          opted_in_at: string;
          signup_source: string;
          status: string;
          subscribed_at: string | null;
          unsubscribed_at: string | null;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          opted_in_at?: string;
          signup_source: string;
          status?: string;
          subscribed_at?: string | null;
          unsubscribed_at?: string | null;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          opted_in_at?: string;
          signup_source?: string;
          status?: string;
          subscribed_at?: string | null;
          unsubscribed_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      application_confirmation_status: {
        Args: { p_application_id?: string; p_token_hash?: string };
        Returns: boolean;
      };
      confirm_application_email: {
        Args: { p_token_hash: string };
        Returns: boolean;
      };
      issue_application_email_token: {
        Args: { p_application_id: string; p_token_hash: string };
        Returns: string;
      };
      mark_application_email_sent: {
        Args: { p_token_hash: string };
        Returns: undefined;
      };
      mark_application_notion_synced: {
        Args: { p_application_id: string; p_notion_page_id: string };
        Returns: boolean;
      };
      pending_notion_applications: {
        Args: { p_limit?: number };
        Returns: {
          achievement: string;
          additional: string | null;
          availability: string;
          collaborators: string | null;
          email: string;
          email_verified_at: string | null;
          full_name: string;
          id: string;
          linkedin: string;
          location: string;
          location_other: string | null;
          phone: string;
          proposal: string;
          referral: string[];
          referral_context: string | null;
          referral_other: string | null;
          reviewed_at: string | null;
          status: string;
          submitted_at: string;
          updated_at: string;
          updates: boolean;
          work_examples: string;
        }[];
        SetofOptions: {
          from: '*';
          to: 'member_applications';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      reissue_application_email_token: {
        Args: { p_previous_hash: string; p_token_hash: string };
        Returns: string;
      };
      request_newsletter_subscription: {
        Args: { p_email: string; p_source?: string };
        Returns: string;
      };
      submit_member_application: {
        Args: { p_application: Json; p_submission_id: string };
        Returns: string;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  'public'
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] &
        DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] &
        DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema['CompositeTypes']
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
