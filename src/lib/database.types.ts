
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "billing_cycles": {
                  Row: {
                    "ends_on": string,"household_id": string,"id": string,"seq": number,"starts_on": string
                  }
                  ComputedFields: never
                  Insert: {
                    "ends_on": string,"household_id": string,"id"?: string,"seq": number,"starts_on": string
                  }
                  Update: {
                    "ends_on"?: string,"household_id"?: string,"id"?: string,"seq"?: number,"starts_on"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "billing_cycles_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"budget_configs": {
                  Row: {
                    "amount_minor": number,"household_id": string,"thresholds": (number)[]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"household_id": string,"thresholds"?: (number)[]
                  }
                  Update: {
                    "amount_minor"?: number,"household_id"?: string,"thresholds"?: (number)[]
                  }
                  Relationships: [
                    {
      foreignKeyName: "budget_configs_household_id_fkey"
      columns: ["household_id"]
isOneToOne: true
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"card_statements": {
                  Row: {
                    "closes_on": string,"cycle_id": string,"due_on": string,"household_id": string,"id": string,"payment_method_id": string,"status": Database["public"]['Enums']["statement_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "closes_on": string,"cycle_id": string,"due_on": string,"household_id": string,"id"?: string,"payment_method_id": string,"status"?: Database["public"]['Enums']["statement_status"]
                  }
                  Update: {
                    "closes_on"?: string,"cycle_id"?: string,"due_on"?: string,"household_id"?: string,"id"?: string,"payment_method_id"?: string,"status"?: Database["public"]['Enums']["statement_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_statements_household_id_cycle_id_fkey"
      columns: ["household_id","cycle_id"]
isOneToOne: false
      referencedRelation: "billing_cycles"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "card_statements_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "card_statements_household_id_payment_method_id_fkey"
      columns: ["household_id","payment_method_id"]
isOneToOne: false
      referencedRelation: "payment_methods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "archived_at": string | null,"created_at": string,"household_id": string,"icon": string | null,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"created_at"?: string,"household_id": string,"icon"?: string | null,"id"?: string,"name": string
                  }
                  Update: {
                    "archived_at"?: string | null,"created_at"?: string,"household_id"?: string,"icon"?: string | null,"id"?: string,"name"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "categories_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    }
                  ]
                },"household_invitations": {
                  Row: {
                    "accepted_at": string | null,"created_at": string,"created_by_member_id": string,"email": string,"expires_at": string,"household_id": string,"id": string,"member_id": string | null,"revoked_at": string | null,"role": Database["public"]['Enums']["member_role"]
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_at"?: string | null,"created_at"?: string,"created_by_member_id": string,"email": string,"expires_at"?: string,"household_id": string,"id"?: string,"member_id"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"]
                  }
                  Update: {
                    "accepted_at"?: string | null,"created_at"?: string,"created_by_member_id"?: string,"email"?: string,"expires_at"?: string,"household_id"?: string,"id"?: string,"member_id"?: string | null,"revoked_at"?: string | null,"role"?: Database["public"]['Enums']["member_role"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_invitations_household_id_created_by_member_id_fkey"
      columns: ["household_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "household_invitations_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_invitations_household_id_member_id_fkey"
      columns: ["household_id","member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"household_members": {
                  Row: {
                    "created_at": string,"display_name": string,"guardian_member_id": string | null,"household_id": string,"id": string,"kind": Database["public"]['Enums']["member_kind"],"left_at": string | null,"notifications_enabled": boolean,"role": Database["public"]['Enums']["member_role"],"split_weight": number,"status": Database["public"]['Enums']["member_status"],"user_id": string | null,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"display_name": string,"guardian_member_id"?: string | null,"household_id": string,"id"?: string,"kind"?: Database["public"]['Enums']["member_kind"],"left_at"?: string | null,"notifications_enabled"?: boolean,"role"?: Database["public"]['Enums']["member_role"],"split_weight"?: number,"status"?: Database["public"]['Enums']["member_status"],"user_id"?: string | null,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "created_at"?: string,"display_name"?: string,"guardian_member_id"?: string | null,"household_id"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["member_kind"],"left_at"?: string | null,"notifications_enabled"?: boolean,"role"?: Database["public"]['Enums']["member_role"],"split_weight"?: number,"status"?: Database["public"]['Enums']["member_status"],"user_id"?: string | null,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "household_members_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "household_members_household_id_guardian_member_id_fkey"
      columns: ["household_id","guardian_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"households": {
                  Row: {
                    "card_counting": Database["public"]['Enums']["card_counting"],"created_at": string,"currency_code": string,"currency_exponent": number,"default_visibility": Database["public"]['Enums']["visibility"],"id": string,"name": string,"period_rule": NonNullable<Json>,"settlement_enabled": boolean,"split_basis": Database["public"]['Enums']["split_basis"],"time_zone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "card_counting"?: Database["public"]['Enums']["card_counting"],"created_at"?: string,"currency_code": string,"currency_exponent": number,"default_visibility"?: Database["public"]['Enums']["visibility"],"id"?: string,"name": string,"period_rule": NonNullable<Json>,"settlement_enabled"?: boolean,"split_basis"?: Database["public"]['Enums']["split_basis"],"time_zone": string
                  }
                  Update: {
                    "card_counting"?: Database["public"]['Enums']["card_counting"],"created_at"?: string,"currency_code"?: string,"currency_exponent"?: number,"default_visibility"?: Database["public"]['Enums']["visibility"],"id"?: string,"name"?: string,"period_rule"?: NonNullable<Json>,"settlement_enabled"?: boolean,"split_basis"?: Database["public"]['Enums']["split_basis"],"time_zone"?: string
                  }
                  Relationships: [
                    
                  ]
                },"payment_cards": {
                  Row: {
                    "archived_at": string | null,"assigned_member_id": string | null,"holder_member_id": string,"household_id": string,"id": string,"label": string | null,"payment_method_id": string,"split_mode": Database["public"]['Enums']["split_mode"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "archived_at"?: string | null,"assigned_member_id"?: string | null,"holder_member_id": string,"household_id": string,"id"?: string,"label"?: string | null,"payment_method_id": string,"split_mode"?: Database["public"]['Enums']["split_mode"] | null
                  }
                  Update: {
                    "archived_at"?: string | null,"assigned_member_id"?: string | null,"holder_member_id"?: string,"household_id"?: string,"id"?: string,"label"?: string | null,"payment_method_id"?: string,"split_mode"?: Database["public"]['Enums']["split_mode"] | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_cards_household_id_assigned_member_id_fkey"
      columns: ["household_id","assigned_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "payment_cards_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_cards_household_id_holder_member_id_fkey"
      columns: ["household_id","holder_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "payment_cards_household_id_payment_method_id_fkey"
      columns: ["household_id","payment_method_id"]
isOneToOne: false
      referencedRelation: "payment_methods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"payment_methods": {
                  Row: {
                    "allows_installments": boolean,"archived_at": string | null,"assigned_member_id": string | null,"closing_rule": Json | null,"created_at": string,"default_split_mode": Database["public"]['Enums']["split_mode"],"due_rule": Json | null,"household_id": string,"id": string,"name": string,"payer_member_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "allows_installments"?: boolean,"archived_at"?: string | null,"assigned_member_id"?: string | null,"closing_rule"?: Json | null,"created_at"?: string,"default_split_mode"?: Database["public"]['Enums']["split_mode"],"due_rule"?: Json | null,"household_id": string,"id"?: string,"name": string,"payer_member_id"?: string | null
                  }
                  Update: {
                    "allows_installments"?: boolean,"archived_at"?: string | null,"assigned_member_id"?: string | null,"closing_rule"?: Json | null,"created_at"?: string,"default_split_mode"?: Database["public"]['Enums']["split_mode"],"due_rule"?: Json | null,"household_id"?: string,"id"?: string,"name"?: string,"payer_member_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_methods_household_id_assigned_member_id_fkey"
      columns: ["household_id","assigned_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "payment_methods_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "payment_methods_household_id_payer_member_id_fkey"
      columns: ["household_id","payer_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"purchases": {
                  Row: {
                    "created_at": string,"created_by_member_id": string,"first_installment": number,"household_id": string,"id": string,"installment_count": number,"payment_method_id": string,"purchased_on": string,"statement_shift": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by_member_id": string,"first_installment"?: number,"household_id": string,"id": string,"installment_count"?: number,"payment_method_id": string,"purchased_on": string,"statement_shift"?: number
                  }
                  Update: {
                    "created_at"?: string,"created_by_member_id"?: string,"first_installment"?: number,"household_id"?: string,"id"?: string,"installment_count"?: number,"payment_method_id"?: string,"purchased_on"?: string,"statement_shift"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "purchases_household_id_created_by_member_id_fkey"
      columns: ["household_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "purchases_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "purchases_household_id_payment_method_id_fkey"
      columns: ["household_id","payment_method_id"]
isOneToOne: false
      referencedRelation: "payment_methods"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"push_tokens": {
                  Row: {
                    "platform": string,"token": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "platform": string,"token": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "platform"?: string,"token"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"recurring_expenses": {
                  Row: {
                    "auto_confirm": boolean,"card_id": string | null,"category_id": string,"concept": string,"created_at": string,"created_by_member_id": string,"date_rule": NonNullable<Json>,"ends_on": string | null,"estimated_minor": number,"household_id": string,"id": string,"paid_by_member_id": string,"payment_method_id": string,"scope": Database["public"]['Enums']["split_scope"],"split_basis": Database["public"]['Enums']["split_basis"] | null,"starts_on": string,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_confirm"?: boolean,"card_id"?: string | null,"category_id": string,"concept": string,"created_at"?: string,"created_by_member_id": string,"date_rule": NonNullable<Json>,"ends_on"?: string | null,"estimated_minor": number,"household_id": string,"id"?: string,"paid_by_member_id": string,"payment_method_id": string,"scope": Database["public"]['Enums']["split_scope"],"split_basis"?: Database["public"]['Enums']["split_basis"] | null,"starts_on": string,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "auto_confirm"?: boolean,"card_id"?: string | null,"category_id"?: string,"concept"?: string,"created_at"?: string,"created_by_member_id"?: string,"date_rule"?: NonNullable<Json>,"ends_on"?: string | null,"estimated_minor"?: number,"household_id"?: string,"id"?: string,"paid_by_member_id"?: string,"payment_method_id"?: string,"scope"?: Database["public"]['Enums']["split_scope"],"split_basis"?: Database["public"]['Enums']["split_basis"] | null,"starts_on"?: string,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_expenses_household_id_category_id_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_expenses_household_id_created_by_member_id_fkey"
      columns: ["household_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_expenses_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recurring_expenses_household_id_paid_by_member_id_fkey"
      columns: ["household_id","paid_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_expenses_household_id_payment_method_id_fkey"
      columns: ["household_id","payment_method_id"]
isOneToOne: false
      referencedRelation: "payment_methods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_expenses_payment_method_id_card_id_fkey"
      columns: ["payment_method_id","card_id"]
isOneToOne: false
      referencedRelation: "payment_cards"
      referencedColumns: ["payment_method_id","id"]
    }
                  ]
                },"recurring_occurrences": {
                  Row: {
                    "cycle_id": string,"estimated_minor": number,"expected_on": string,"household_id": string,"id": string,"recurring_id": string,"status": Database["public"]['Enums']["occurrence_status"],"transaction_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cycle_id": string,"estimated_minor": number,"expected_on": string,"household_id": string,"id"?: string,"recurring_id": string,"status"?: Database["public"]['Enums']["occurrence_status"],"transaction_id"?: string | null
                  }
                  Update: {
                    "cycle_id"?: string,"estimated_minor"?: number,"expected_on"?: string,"household_id"?: string,"id"?: string,"recurring_id"?: string,"status"?: Database["public"]['Enums']["occurrence_status"],"transaction_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_occurrences_household_id_cycle_id_fkey"
      columns: ["household_id","cycle_id"]
isOneToOne: false
      referencedRelation: "billing_cycles"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_occurrences_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recurring_occurrences_household_id_recurring_id_fkey"
      columns: ["household_id","recurring_id"]
isOneToOne: false
      referencedRelation: "recurring_expenses"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_occurrences_household_id_transaction_id_fkey"
      columns: ["household_id","transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"recurring_shares": {
                  Row: {
                    "household_id": string,"member_id": string,"recurring_id": string,"weight": number
                  }
                  ComputedFields: never
                  Insert: {
                    "household_id": string,"member_id": string,"recurring_id": string,"weight": number
                  }
                  Update: {
                    "household_id"?: string,"member_id"?: string,"recurring_id"?: string,"weight"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "recurring_shares_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "recurring_shares_household_id_member_id_fkey"
      columns: ["household_id","member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "recurring_shares_household_id_recurring_id_fkey"
      columns: ["household_id","recurring_id"]
isOneToOne: false
      referencedRelation: "recurring_expenses"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"settlement_payments": {
                  Row: {
                    "amount_minor": number,"created_at": string,"created_by_member_id": string,"from_member_id": string,"household_id": string,"id": string,"note": string | null,"paid_on": string,"rejection_note": string | null,"resolved_at": string | null,"resolved_by_member_id": string | null,"resolved_by_payer": boolean,"resolved_on_behalf": boolean,"status": Database["public"]['Enums']["payment_status"],"to_member_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"created_at"?: string,"created_by_member_id": string,"from_member_id": string,"household_id": string,"id"?: string,"note"?: string | null,"paid_on": string,"rejection_note"?: string | null,"resolved_at"?: string | null,"resolved_by_member_id"?: string | null,"resolved_by_payer"?: boolean,"resolved_on_behalf"?: boolean,"status"?: Database["public"]['Enums']["payment_status"],"to_member_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"created_at"?: string,"created_by_member_id"?: string,"from_member_id"?: string,"household_id"?: string,"id"?: string,"note"?: string | null,"paid_on"?: string,"rejection_note"?: string | null,"resolved_at"?: string | null,"resolved_by_member_id"?: string | null,"resolved_by_payer"?: boolean,"resolved_on_behalf"?: boolean,"status"?: Database["public"]['Enums']["payment_status"],"to_member_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "settlement_payments_household_id_created_by_member_id_fkey"
      columns: ["household_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "settlement_payments_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "settlement_payments_household_id_from_member_id_fkey"
      columns: ["household_id","from_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "settlement_payments_household_id_resolved_by_member_id_fkey"
      columns: ["household_id","resolved_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "settlement_payments_household_id_to_member_id_fkey"
      columns: ["household_id","to_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"transaction_shares": {
                  Row: {
                    "amount_minor": number,"household_id": string,"member_id": string,"transaction_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"household_id": string,"member_id": string,"transaction_id": string
                  }
                  Update: {
                    "amount_minor"?: number,"household_id"?: string,"member_id"?: string,"transaction_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "transaction_shares_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transaction_shares_household_id_member_id_fkey"
      columns: ["household_id","member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transaction_shares_household_id_transaction_id_fkey"
      columns: ["household_id","transaction_id"]
isOneToOne: false
      referencedRelation: "transactions"
      referencedColumns: ["household_id","id"]
    }
                  ]
                },"transactions": {
                  Row: {
                    "amount_minor": number,"card_id": string | null,"category_id": string,"concept": string | null,"created_at": string,"created_by_member_id": string,"cycle_id": string,"deleted_at": string | null,"deleted_by_member_id": string | null,"household_id": string,"id": string,"installment_count": number,"installment_number": number,"is_refund": boolean,"paid_by_member_id": string,"payment_method_id": string,"purchase_id": string,"purchased_on": string,"refund_of_purchase_id": string | null,"scope": Database["public"]['Enums']["split_scope"],"statement_id": string | null,"updated_at": string | null,"updated_by_member_id": string | null,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_minor": number,"card_id"?: string | null,"category_id": string,"concept"?: string | null,"created_at"?: string,"created_by_member_id": string,"cycle_id": string,"deleted_at"?: string | null,"deleted_by_member_id"?: string | null,"household_id": string,"id"?: string,"installment_count"?: number,"installment_number"?: number,"is_refund"?: boolean,"paid_by_member_id": string,"payment_method_id": string,"purchase_id": string,"purchased_on": string,"refund_of_purchase_id"?: string | null,"scope": Database["public"]['Enums']["split_scope"],"statement_id"?: string | null,"updated_at"?: string | null,"updated_by_member_id"?: string | null,"visibility": Database["public"]['Enums']["visibility"]
                  }
                  Update: {
                    "amount_minor"?: number,"card_id"?: string | null,"category_id"?: string,"concept"?: string | null,"created_at"?: string,"created_by_member_id"?: string,"cycle_id"?: string,"deleted_at"?: string | null,"deleted_by_member_id"?: string | null,"household_id"?: string,"id"?: string,"installment_count"?: number,"installment_number"?: number,"is_refund"?: boolean,"paid_by_member_id"?: string,"payment_method_id"?: string,"purchase_id"?: string,"purchased_on"?: string,"refund_of_purchase_id"?: string | null,"scope"?: Database["public"]['Enums']["split_scope"],"statement_id"?: string | null,"updated_at"?: string | null,"updated_by_member_id"?: string | null,"visibility"?: Database["public"]['Enums']["visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "transactions_household_id_category_id_fkey"
      columns: ["household_id","category_id"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_created_by_member_id_fkey"
      columns: ["household_id","created_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_cycle_id_fkey"
      columns: ["household_id","cycle_id"]
isOneToOne: false
      referencedRelation: "billing_cycles"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_deleted_by_member_id_fkey"
      columns: ["household_id","deleted_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_fkey"
      columns: ["household_id"]
isOneToOne: false
      referencedRelation: "households"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "transactions_household_id_paid_by_member_id_fkey"
      columns: ["household_id","paid_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_payment_method_id_fkey"
      columns: ["household_id","payment_method_id"]
isOneToOne: false
      referencedRelation: "payment_methods"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_purchase_id_fkey"
      columns: ["household_id","purchase_id"]
isOneToOne: false
      referencedRelation: "purchases"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_refund_of_purchase_id_fkey"
      columns: ["household_id","refund_of_purchase_id"]
isOneToOne: false
      referencedRelation: "purchases"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_statement_id_fkey"
      columns: ["household_id","statement_id"]
isOneToOne: false
      referencedRelation: "card_statements"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_household_id_updated_by_member_id_fkey"
      columns: ["household_id","updated_by_member_id"]
isOneToOne: false
      referencedRelation: "household_members"
      referencedColumns: ["household_id","id"]
    },{
      foreignKeyName: "transactions_payment_method_id_card_id_fkey"
      columns: ["payment_method_id","card_id"]
isOneToOne: false
      referencedRelation: "payment_cards"
      referencedColumns: ["payment_method_id","id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "accept_invitation":
{ Args: { "p_invitation": string }; Returns: string
                           },
"add_unconnected_member":
{ Args: { "p_display_name": string,"p_guardian": string }; Returns: string
                           },
"archive_card":
{ Args: { "p_id": string }; Returns: undefined
                           },
"archive_payment_method":
{ Args: { "p_id": string }; Returns: undefined
                           },
"confirm_statement":
{ Args: { "p_statement": string }; Returns: undefined
                           },
"create_household":
{ Args: { "p_cash_name": string,"p_categories": (string)[],"p_currency_code": string,"p_currency_exponent": number,"p_default_visibility": Database["public"]['Enums']["visibility"],"p_display_name": string,"p_my_weight": number,"p_name": string,"p_period_rule": Json,"p_split_basis": Database["public"]['Enums']["split_basis"],"p_time_zone": string,"p_unconnected": Json }; Returns: string
                           },
"create_invitation":
{ Args: { "p_email": string,"p_member": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: string
                           },
"current_period":
{ Args: Record<PropertyKey, never>; Returns: {
              "ends_on": string,"starts_on": string
            }[]
                           },
"deactivate_member":
{ Args: { "p_archive": boolean,"p_guardian": string,"p_member": string }; Returns: undefined
                           },
"enable_fund":
{ Args: { "p_display_name": string,"p_guardian": string }; Returns: string
                           },
"leave_household":
{ Args: { "p_archive": boolean,"p_confirm_name": string,"p_successors": (string)[] }; Returns: undefined
                           },
"my_balances":
{ Args: { "p_member"?: string }; Returns: {
              "other_member_id": string,"owed_minor": number
            }[]
                           },
"prepare_statements":
{ Args: { "p_method": string }; Returns: undefined
                           },
"preview_invitation":
{ Args: Record<PropertyKey, never>; Returns: {
              "household_name": string,"id": string,"invited_by": string
            }[]
                           },
"revoke_invitation":
{ Args: { "p_invitation": string }; Returns: undefined
                           },
"save_card":
{ Args: { "p_assigned": string,"p_holder": string,"p_id": string,"p_label": string,"p_method": string,"p_split_mode": Database["public"]['Enums']["split_mode"] }; Returns: string
                           },
"save_payment_method":
{ Args: { "p_assigned": string,"p_closing_rule": Json,"p_due_rule": Json,"p_first_closes_on": string,"p_first_cycle_offset": number,"p_id": string,"p_installments": boolean,"p_name": string,"p_payer": string,"p_split_mode": Database["public"]['Enums']["split_mode"] }; Returns: string
                           },
"set_household_split":
{ Args: { "p_basis": Database["public"]['Enums']["split_basis"],"p_weights": Json }; Returns: undefined
                           },
"set_my_profile":
{ Args: { "p_display_name": string,"p_notifications": boolean,"p_visibility": Database["public"]['Enums']["visibility"] }; Returns: undefined
                           },
"set_period_rule":
{ Args: { "p_rule": Json }; Returns: undefined
                           },
"set_statement_dates":
{ Args: { "p_closes_on": string,"p_due_on": string,"p_statement": string }; Returns: undefined
                           },
"update_member":
{ Args: { "p_display_name": string,"p_guardian": string,"p_member": string,"p_role": Database["public"]['Enums']["member_role"] }; Returns: undefined
                           }
          }
          Enums: {
            "card_counting": "purchase_date"|"closing_date"|"due_date","member_kind": "person"|"fund","member_role": "admin"|"member","member_status": "active"|"inactive","occurrence_status": "pending"|"confirmed"|"skipped","payment_status": "pending"|"confirmed"|"rejected"|"cancelled","split_basis": "equal"|"percentage","split_mode": "household_rule"|"assigned_to_member"|"ask_always","split_scope": "common"|"partial"|"personal","statement_status": "estimated"|"confirmed","visibility": "open"|"private"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            "card_counting": ["purchase_date", "closing_date", "due_date"],"member_kind": ["person", "fund"],"member_role": ["admin", "member"],"member_status": ["active", "inactive"],"occurrence_status": ["pending", "confirmed", "skipped"],"payment_status": ["pending", "confirmed", "rejected", "cancelled"],"split_basis": ["equal", "percentage"],"split_mode": ["household_rule", "assigned_to_member", "ask_always"],"split_scope": ["common", "partial", "personal"],"statement_status": ["estimated", "confirmed"],"visibility": ["open", "private"]
          }
        }
} as const
