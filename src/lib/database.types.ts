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
          token_hash: string;
          application_id: string;
          email: string;
          created_at: string;
          expires_at: string;
          sent_at: string | null;
          consumed_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          token_hash: string;
          application_id: string;
          email: string;
          created_at?: string;
          expires_at?: string;
          sent_at?: string | null;
          consumed_at?: string | null;
        };
        Update: {
          token_hash?: string;
          application_id?: string;
          email?: string;
          created_at?: string;
          expires_at?: string;
          sent_at?: string | null;
          consumed_at?: string | null;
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
      member_applications: {
        Row: {
          id: string;
          full_name: string;
          email: string;
          phone: string;
          linkedin: string;
          location: string;
          location_other: string | null;
          referral: string[];
          referral_other: string | null;
          referral_context: string | null;
          achievement: string;
          work_examples: string;
          proposal: string;
          availability: string;
          collaborators: string | null;
          updates: boolean;
          additional: string | null;
          status: string;
          submitted_at: string;
          updated_at: string;
          email_verified_at: string | null;
          reviewed_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          full_name: string;
          email: string;
          phone: string;
          linkedin: string;
          location: string;
          location_other?: string | null;
          referral: string[];
          referral_other?: string | null;
          referral_context?: string | null;
          achievement: string;
          work_examples: string;
          proposal: string;
          availability: string;
          collaborators?: string | null;
          updates?: boolean;
          additional?: string | null;
          status?: string;
          submitted_at?: string;
          updated_at?: string;
          email_verified_at?: string | null;
          reviewed_at?: string | null;
        };
        Update: {
          id?: string;
          full_name?: string;
          email?: string;
          phone?: string;
          linkedin?: string;
          location?: string;
          location_other?: string | null;
          referral?: string[];
          referral_other?: string | null;
          referral_context?: string | null;
          achievement?: string;
          work_examples?: string;
          proposal?: string;
          availability?: string;
          collaborators?: string | null;
          updates?: boolean;
          additional?: string | null;
          status?: string;
          submitted_at?: string;
          updated_at?: string;
          email_verified_at?: string | null;
          reviewed_at?: string | null;
        };
        Relationships: [];
      };
      newsletter_subscriptions: {
        Row: {
          id: string;
          email: string;
          status: string;
          signup_source: string;
          opted_in_at: string;
          subscribed_at: string | null;
          unsubscribed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          id?: string;
          email: string;
          status?: string;
          signup_source: string;
          opted_in_at?: string;
          subscribed_at?: string | null;
          unsubscribed_at?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          email?: string;
          status?: string;
          signup_source?: string;
          opted_in_at?: string;
          subscribed_at?: string | null;
          unsubscribed_at?: string | null;
          created_at?: string;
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
      reissue_application_email_token: {
        Args: { p_token_hash: string; p_previous_hash: string };
        Returns: string;
      };
      request_newsletter_subscription: {
        Args: { p_source?: string; p_email: string };
        Returns: string;
      };
      submit_member_application: {
        Args: { p_submission_id: string; p_application: Json };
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
