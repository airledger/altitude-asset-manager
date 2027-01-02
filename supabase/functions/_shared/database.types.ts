
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "accounts_connections": {
                  Row: {
                    "connected_at": string,"connected_by": string | null,"expires_at": string,"last_error": string,"last_sync_at": string | null,"org_id": string,"system": string,"tenant_id": string,"tenant_name": string,"tokens": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connected_at"?: string,"connected_by"?: string | null,"expires_at": string,"last_error"?: string,"last_sync_at"?: string | null,"org_id": string,"system": string,"tenant_id": string,"tenant_name"?: string,"tokens": string
                  }
                  Update: {
                    "connected_at"?: string,"connected_by"?: string | null,"expires_at"?: string,"last_error"?: string,"last_sync_at"?: string | null,"org_id"?: string,"system"?: string,"tenant_id"?: string,"tenant_name"?: string,"tokens"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_connections_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"accounts_oauth_states": {
                  Row: {
                    "called_back_at": string | null,"code": string | null,"created_at": string,"org_id": string,"realm_id": string | null,"return_to": string,"state": string,"system": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "called_back_at"?: string | null,"code"?: string | null,"created_at"?: string,"org_id": string,"realm_id"?: string | null,"return_to"?: string,"state": string,"system": string,"user_id": string
                  }
                  Update: {
                    "called_back_at"?: string | null,"code"?: string | null,"created_at"?: string,"org_id"?: string,"realm_id"?: string | null,"return_to"?: string,"state"?: string,"system"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "accounts_oauth_states_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"asset_counters": {
                  Row: {
                    "last_no": number,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "last_no"?: number,"org_id": string
                  }
                  Update: {
                    "last_no"?: number,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "asset_counters_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"audit_log": {
                  Row: {
                    "action": string,"actor": string | null,"at": string,"detail": NonNullable<Json>,"entity": string,"entity_id": string | null,"id": number,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor"?: string | null,"at"?: string,"detail"?: NonNullable<Json>,"entity": string,"entity_id"?: string | null,"id"?: never,"org_id": string
                  }
                  Update: {
                    "action"?: string,"actor"?: string | null,"at"?: string,"detail"?: NonNullable<Json>,"entity"?: string,"entity_id"?: string | null,"id"?: never,"org_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"busy_blocks": {
                  Row: {
                    "all_day": boolean,"ends_at": string,"id": string,"org_id": string,"starts_at": string,"title": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "all_day"?: boolean,"ends_at": string,"id"?: string,"org_id": string,"starts_at": string,"title"?: string,"user_id": string
                  }
                  Update: {
                    "all_day"?: boolean,"ends_at"?: string,"id"?: string,"org_id"?: string,"starts_at"?: string,"title"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "busy_blocks_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"calendar_feeds": {
                  Row: {
                    "created_at": string,"created_by": string | null,"org_id": string,"person_id": string | null,"token": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"org_id": string,"person_id"?: string | null,"token"?: string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"org_id"?: string,"person_id"?: string | null,"token"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "calendar_feeds_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "calendar_feeds_person_id_fkey"
      columns: ["person_id","org_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"card_payments": {
                  Row: {
                    "amount": number,"currency": string,"id": string,"invoice_id": string,"org_id": string,"paid_at": string,"stripe_session": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"currency"?: string,"id"?: string,"invoice_id": string,"org_id": string,"paid_at"?: string,"stripe_session": string
                  }
                  Update: {
                    "amount"?: number,"currency"?: string,"id"?: string,"invoice_id"?: string,"org_id"?: string,"paid_at"?: string,"stripe_session"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "card_payments_invoice_id_org_id_fkey"
      columns: ["invoice_id","org_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "card_payments_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"client_billing": {
                  Row: {
                    "accounts_name": string,"client_id": string,"external_id": string | null,"external_system": string | null,"external_tenant": string | null,"org_id": string,"plan_billing": string | null,"plan_price": number | null,"sage_ref": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accounts_name"?: string,"client_id": string,"external_id"?: string | null,"external_system"?: string | null,"external_tenant"?: string | null,"org_id": string,"plan_billing"?: string | null,"plan_price"?: number | null,"sage_ref"?: string,"updated_at"?: string
                  }
                  Update: {
                    "accounts_name"?: string,"client_id"?: string,"external_id"?: string | null,"external_system"?: string | null,"external_tenant"?: string | null,"org_id"?: string,"plan_billing"?: string | null,"plan_price"?: number | null,"sage_ref"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "client_billing_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "client_billing_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"clients": {
                  Row: {
                    "billing_address": string,"contact_name": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"email": string,"id": string,"import_id": string | null,"legacy_id": string | null,"name": string,"notes": string,"on_service_plan": boolean,"org_id": string,"phone": string,"postcode": string,"preferred_contact": string,"reminders_opt_in": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing_address"?: string,"contact_name"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"email"?: string,"id"?: string,"import_id"?: string | null,"legacy_id"?: string | null,"name": string,"notes"?: string,"on_service_plan"?: boolean,"org_id": string,"phone"?: string,"postcode"?: string,"preferred_contact"?: string,"reminders_opt_in"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "billing_address"?: string,"contact_name"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"email"?: string,"id"?: string,"import_id"?: string | null,"legacy_id"?: string | null,"name"?: string,"notes"?: string,"on_service_plan"?: boolean,"org_id"?: string,"phone"?: string,"postcode"?: string,"preferred_contact"?: string,"reminders_opt_in"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "clients_import_id_fkey"
      columns: ["import_id","org_id"]
isOneToOne: false
      referencedRelation: "imports"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "clients_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"contact_logs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"date": string,"id": string,"method": string,"note": string,"org_id": string,"system_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"date": string,"id"?: string,"method"?: string,"note"?: string,"org_id": string,"system_id": string
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"date"?: string,"id"?: string,"method"?: string,"note"?: string,"org_id"?: string,"system_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contact_logs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contact_logs_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"contract_bills": {
                  Row: {
                    "contract_id": string,"created_at": string,"invoice_id": string | null,"org_id": string,"period_start": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"created_at"?: string,"invoice_id"?: string | null,"org_id": string,"period_start": string
                  }
                  Update: {
                    "contract_id"?: string,"created_at"?: string,"invoice_id"?: string | null,"org_id"?: string,"period_start"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_bills_contract_id_org_id_fkey"
      columns: ["contract_id","org_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "contract_bills_invoice_id_fkey"
      columns: ["invoice_id","org_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "contract_bills_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"contract_prices": {
                  Row: {
                    "billing": string,"contract_id": string,"next_bill_date": string | null,"org_id": string,"price": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing"?: string,"contract_id": string,"next_bill_date"?: string | null,"org_id": string,"price"?: number,"updated_at"?: string
                  }
                  Update: {
                    "billing"?: string,"contract_id"?: string,"next_bill_date"?: string | null,"org_id"?: string,"price"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_prices_contract_id_org_id_fkey"
      columns: ["contract_id","org_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "contract_prices_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"contract_systems": {
                  Row: {
                    "contract_id": string,"org_id": string,"system_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "contract_id": string,"org_id": string,"system_id": string
                  }
                  Update: {
                    "contract_id"?: string,"org_id"?: string,"system_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "contract_systems_contract_id_org_id_fkey"
      columns: ["contract_id","org_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "contract_systems_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "contract_systems_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"contracts": {
                  Row: {
                    "auto_renew": boolean,"client_id": string,"created_at": string,"end_date": string,"id": string,"name": string,"notes": string,"org_id": string,"start_date": string,"status": string,"updated_at": string,"visit_type": string,"visits_per_year": number
                  }
                  ComputedFields: never
                  Insert: {
                    "auto_renew"?: boolean,"client_id": string,"created_at"?: string,"end_date": string,"id"?: string,"name"?: string,"notes"?: string,"org_id": string,"start_date": string,"status"?: string,"updated_at"?: string,"visit_type"?: string,"visits_per_year"?: number
                  }
                  Update: {
                    "auto_renew"?: boolean,"client_id"?: string,"created_at"?: string,"end_date"?: string,"id"?: string,"name"?: string,"notes"?: string,"org_id"?: string,"start_date"?: string,"status"?: string,"updated_at"?: string,"visit_type"?: string,"visits_per_year"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "contracts_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "contracts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"cylinders": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"holder": string,"id": string,"kind": string,"notes": string,"org_id": string,"received_on": string,"refrigerant": string,"returned_on": string | null,"size_kg": number,"status": string,"supplier": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"holder"?: string,"id"?: string,"kind": string,"notes"?: string,"org_id": string,"received_on"?: string,"refrigerant": string,"returned_on"?: string | null,"size_kg": number,"status"?: string,"supplier"?: string,"updated_at"?: string
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"holder"?: string,"id"?: string,"kind"?: string,"notes"?: string,"org_id"?: string,"received_on"?: string,"refrigerant"?: string,"returned_on"?: string | null,"size_kg"?: number,"status"?: string,"supplier"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "cylinders_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"deleted_businesses": {
                  Row: {
                    "deleted_at": string,"deleted_by": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "deleted_at"?: string,"deleted_by": string,"org_id": string
                  }
                  Update: {
                    "deleted_at"?: string,"deleted_by"?: string,"org_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"demo_requests": {
                  Row: {
                    "best_time": string | null,"business": string,"created_at": string,"email": string,"engineers": string | null,"id": string,"name": string,"notes": string | null,"phone": string | null,"source": string | null,"updated_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "best_time"?: string | null,"business": string,"created_at"?: string,"email": string,"engineers"?: string | null,"id"?: string,"name": string,"notes"?: string | null,"phone"?: string | null,"source"?: string | null,"updated_at"?: string | null
                  }
                  Update: {
                    "best_time"?: string | null,"business"?: string,"created_at"?: string,"email"?: string,"engineers"?: string | null,"id"?: string,"name"?: string,"notes"?: string | null,"phone"?: string | null,"source"?: string | null,"updated_at"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"diary_links": {
                  Row: {
                    "claimed_at": string | null,"created_at": string,"error": string,"id": string,"org_id": string,"show_titles": boolean,"synced_at": string | null,"url": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string | null,"created_at"?: string,"error"?: string,"id"?: string,"org_id": string,"show_titles"?: boolean,"synced_at"?: string | null,"url": string,"user_id"?: string
                  }
                  Update: {
                    "claimed_at"?: string | null,"created_at"?: string,"error"?: string,"id"?: string,"org_id"?: string,"show_titles"?: boolean,"synced_at"?: string | null,"url"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "diary_links_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"docs": {
                  Row: {
                    "col": string,"data": NonNullable<Json>,"id": string,"org_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "col": string,"data"?: NonNullable<Json>,"id": string,"org_id": string,"updated_at"?: string
                  }
                  Update: {
                    "col"?: string,"data"?: NonNullable<Json>,"id"?: string,"org_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "docs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"document_signoffs": {
                  Row: {
                    "document_id": string,"id": string,"job_id": string,"name": string,"org_id": string,"recorded_at": string,"signed_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "document_id": string,"id"?: string,"job_id": string,"name": string,"org_id": string,"recorded_at"?: string,"signed_at"?: string,"user_id"?: string
                  }
                  Update: {
                    "document_id"?: string,"id"?: string,"job_id"?: string,"name"?: string,"org_id"?: string,"recorded_at"?: string,"signed_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "document_signoffs_document_id_org_id_fkey"
      columns: ["document_id","org_id"]
isOneToOne: false
      referencedRelation: "documents"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "document_signoffs_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "document_signoffs_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "document_signoffs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"documents": {
                  Row: {
                    "created_at": string,"created_by": string | null,"expires_on": string | null,"file_id": string,"id": string,"job_id": string | null,"kind": string,"name": string,"org_id": string,"person_id": string | null,"system_id": string | null,"unit_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"file_id": string,"id"?: string,"job_id"?: string | null,"kind"?: string,"name": string,"org_id": string,"person_id"?: string | null,"system_id"?: string | null,"unit_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"expires_on"?: string | null,"file_id"?: string,"id"?: string,"job_id"?: string | null,"kind"?: string,"name"?: string,"org_id"?: string,"person_id"?: string | null,"system_id"?: string | null,"unit_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "documents_file_id_org_id_fkey"
      columns: ["file_id","org_id"]
isOneToOne: false
      referencedRelation: "files"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "documents_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "documents_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "documents_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "documents_person_fk"
      columns: ["person_id","org_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "documents_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "documents_unit_id_org_id_fkey"
      columns: ["unit_id","org_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"email_log": {
                  Row: {
                    "id": string,"kind": string,"org_id": string,"provider_id": string,"report_id": string | null,"sent": boolean,"sent_at": string,"sent_by": string | null,"sent_to": (string)[],"subject": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"kind": string,"org_id": string,"provider_id"?: string,"report_id"?: string | null,"sent"?: boolean,"sent_at"?: string,"sent_by"?: string | null,"sent_to": (string)[],"subject"?: string
                  }
                  Update: {
                    "id"?: string,"kind"?: string,"org_id"?: string,"provider_id"?: string,"report_id"?: string | null,"sent"?: boolean,"sent_at"?: string,"sent_by"?: string | null,"sent_to"?: (string)[],"subject"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "email_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "email_log_report_id_fkey"
      columns: ["report_id","org_id"]
isOneToOne: false
      referencedRelation: "service_reports"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"equipment_models": {
                  Row: {
                    "capacity_kw": number | null,"charge_kg": number | null,"created_at": string,"created_by": string | null,"id": string,"indoor_type": string | null,"manufacturer": string,"model": string,"org_id": string | null,"range": string,"refrigerant": string,"role": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "capacity_kw"?: number | null,"charge_kg"?: number | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"indoor_type"?: string | null,"manufacturer": string,"model"?: string,"org_id"?: string | null,"range"?: string,"refrigerant"?: string,"role": string,"updated_at"?: string
                  }
                  Update: {
                    "capacity_kw"?: number | null,"charge_kg"?: number | null,"created_at"?: string,"created_by"?: string | null,"id"?: string,"indoor_type"?: string | null,"manufacturer"?: string,"model"?: string,"org_id"?: string | null,"range"?: string,"refrigerant"?: string,"role"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "equipment_models_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"file_purges": {
                  Row: {
                    "deleted_at": string,"org_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "deleted_at"?: string,"org_id": string
                  }
                  Update: {
                    "deleted_at"?: string,"org_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"files": {
                  Row: {
                    "bucket": string,"content_type": string,"created_at": string,"created_by": string | null,"id": string,"kind": string,"org_id": string,"path": string,"sha256": string | null,"size_bytes": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "bucket": string,"content_type"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind": string,"org_id": string,"path": string,"sha256"?: string | null,"size_bytes"?: number | null
                  }
                  Update: {
                    "bucket"?: string,"content_type"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"kind"?: string,"org_id"?: string,"path"?: string,"sha256"?: string | null,"size_bytes"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "files_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"form_attempts": {
                  Row: {
                    "at": string,"form": string,"id": number,"ip_hash": string
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"form": string,"id"?: never,"ip_hash"?: string
                  }
                  Update: {
                    "at"?: string,"form"?: string,"id"?: never,"ip_hash"?: string
                  }
                  Relationships: [
                    
                  ]
                },"form_templates": {
                  Row: {
                    "active": boolean,"created_at": string,"fields": NonNullable<Json>,"id": string,"job_types": (string)[],"name": string,"org_id": string,"required": boolean,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"created_at"?: string,"fields"?: NonNullable<Json>,"id"?: string,"job_types"?: (string)[],"name": string,"org_id": string,"required"?: boolean,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"created_at"?: string,"fields"?: NonNullable<Json>,"id"?: string,"job_types"?: (string)[],"name"?: string,"org_id"?: string,"required"?: boolean,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "form_templates_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"imports": {
                  Row: {
                    "clients": number,"created_at": string,"created_by": string | null,"file_name": string,"id": string,"jobs": number,"org_id": string,"systems": number,"undone_at": string | null,"units": number
                  }
                  ComputedFields: never
                  Insert: {
                    "clients"?: number,"created_at"?: string,"created_by"?: string | null,"file_name"?: string,"id"?: string,"jobs"?: number,"org_id": string,"systems"?: number,"undone_at"?: string | null,"units"?: number
                  }
                  Update: {
                    "clients"?: number,"created_at"?: string,"created_by"?: string | null,"file_name"?: string,"id"?: string,"jobs"?: number,"org_id"?: string,"systems"?: number,"undone_at"?: string | null,"units"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "imports_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"invites": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"email": string | null,"expires_at": string,"org_id": string | null,"person_id": string | null,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"expires_at"?: string,"org_id"?: string | null,"person_id"?: string | null,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "code"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string | null,"expires_at"?: string,"org_id"?: string | null,"person_id"?: string | null,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "invites_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invites_person_id_fkey"
      columns: ["person_id","org_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"invoice_checkouts": {
                  Row: {
                    "amount_pence": number,"created_at": string,"invoice_id": string,"org_id": string,"session_id": string,"stripe_account": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_pence": number,"created_at"?: string,"invoice_id": string,"org_id": string,"session_id": string,"stripe_account": string,"url": string
                  }
                  Update: {
                    "amount_pence"?: number,"created_at"?: string,"invoice_id"?: string,"org_id"?: string,"session_id"?: string,"stripe_account"?: string,"url"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_checkouts_invoice_id_org_id_fkey"
      columns: ["invoice_id","org_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "invoice_checkouts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_counters": {
                  Row: {
                    "next_number": number,"org_id": string,"prefix": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "next_number"?: number,"org_id": string,"prefix"?: string,"updated_at"?: string
                  }
                  Update: {
                    "next_number"?: number,"org_id"?: string,"prefix"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_counters_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"invoice_lines": {
                  Row: {
                    "description": string,"id": string,"invoice_id": string,"org_id": string,"position": number,"qty": number,"unit_price": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"id"?: string,"invoice_id": string,"org_id": string,"position"?: number,"qty": number,"unit_price": number
                  }
                  Update: {
                    "description"?: string,"id"?: string,"invoice_id"?: string,"org_id"?: string,"position"?: number,"qty"?: number,"unit_price"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoice_lines_invoice_id_org_id_fkey"
      columns: ["invoice_id","org_id"]
isOneToOne: false
      referencedRelation: "invoices"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "invoice_lines_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"invoices": {
                  Row: {
                    "amount_paid": number,"auto": boolean,"client_id": string,"created_at": string,"created_by": string | null,"date": string,"due_date": string | null,"exported_at": string | null,"external_id": string | null,"external_system": string | null,"external_tenant": string | null,"id": string,"job_id": string | null,"legacy_id": string | null,"number": string,"org_id": string,"overpaid": number,"paid_at": string | null,"pay_token": string,"reference": string,"status": string,"sync_error": string,"sync_status": string | null,"synced_at": string | null,"updated_at": string,"vat_rate": number
                  }
                  ComputedFields: never
                  Insert: {
                    "amount_paid"?: number,"auto"?: boolean,"client_id": string,"created_at"?: string,"created_by"?: string | null,"date": string,"due_date"?: string | null,"exported_at"?: string | null,"external_id"?: string | null,"external_system"?: string | null,"external_tenant"?: string | null,"id"?: string,"job_id"?: string | null,"legacy_id"?: string | null,"number": string,"org_id": string,"overpaid"?: number,"paid_at"?: string | null,"pay_token"?: string,"reference"?: string,"status"?: string,"sync_error"?: string,"sync_status"?: string | null,"synced_at"?: string | null,"updated_at"?: string,"vat_rate"?: number
                  }
                  Update: {
                    "amount_paid"?: number,"auto"?: boolean,"client_id"?: string,"created_at"?: string,"created_by"?: string | null,"date"?: string,"due_date"?: string | null,"exported_at"?: string | null,"external_id"?: string | null,"external_system"?: string | null,"external_tenant"?: string | null,"id"?: string,"job_id"?: string | null,"legacy_id"?: string | null,"number"?: string,"org_id"?: string,"overpaid"?: number,"paid_at"?: string | null,"pay_token"?: string,"reference"?: string,"status"?: string,"sync_error"?: string,"sync_status"?: string | null,"synced_at"?: string | null,"updated_at"?: string,"vat_rate"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invoices_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "invoices_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "invoices_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "invoices_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_commissioning": {
                  Row: {
                    "added_cylinder": string | null,"added_kg": number | null,"customer_name": string,"decay_held": boolean | null,"handover": boolean,"job_id": string,"org_id": string,"pipe_m": number | null,"pressure_bar": number | null,"pressure_held": boolean | null,"pressure_mins": number | null,"vacuum_microns": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "added_cylinder"?: string | null,"added_kg"?: number | null,"customer_name"?: string,"decay_held"?: boolean | null,"handover"?: boolean,"job_id": string,"org_id": string,"pipe_m"?: number | null,"pressure_bar"?: number | null,"pressure_held"?: boolean | null,"pressure_mins"?: number | null,"vacuum_microns"?: number | null
                  }
                  Update: {
                    "added_cylinder"?: string | null,"added_kg"?: number | null,"customer_name"?: string,"decay_held"?: boolean | null,"handover"?: boolean,"job_id"?: string,"org_id"?: string,"pipe_m"?: number | null,"pressure_bar"?: number | null,"pressure_held"?: boolean | null,"pressure_mins"?: number | null,"vacuum_microns"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_commissioning_added_cylinder_org_id_fkey"
      columns: ["added_cylinder","org_id"]
isOneToOne: false
      referencedRelation: "cylinder_levels"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_commissioning_added_cylinder_org_id_fkey"
      columns: ["added_cylinder","org_id"]
isOneToOne: false
      referencedRelation: "cylinders"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_commissioning_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_commissioning_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_commissioning_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_forms": {
                  Row: {
                    "answers": NonNullable<Json>,"completed_at": string | null,"completed_by": string,"fields": NonNullable<Json>,"id": string,"job_id": string,"name": string,"org_id": string,"template_id": string | null,"updated_at": string,"updated_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "answers"?: NonNullable<Json>,"completed_at"?: string | null,"completed_by"?: string,"fields": NonNullable<Json>,"id"?: string,"job_id": string,"name": string,"org_id": string,"template_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Update: {
                    "answers"?: NonNullable<Json>,"completed_at"?: string | null,"completed_by"?: string,"fields"?: NonNullable<Json>,"id"?: string,"job_id"?: string,"name"?: string,"org_id"?: string,"template_id"?: string | null,"updated_at"?: string,"updated_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_forms_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_forms_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_forms_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "job_forms_template_id_org_id_fkey"
      columns: ["template_id","org_id"]
isOneToOne: false
      referencedRelation: "form_templates"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"job_invites": {
                  Row: {
                    "cancelled": boolean,"email": string,"fingerprint": string,"job_id": string,"org_id": string,"sent_at": string,"sequence": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancelled"?: boolean,"email": string,"fingerprint"?: string,"job_id": string,"org_id": string,"sent_at"?: string,"sequence"?: number
                  }
                  Update: {
                    "cancelled"?: boolean,"email"?: string,"fingerprint"?: string,"job_id"?: string,"org_id"?: string,"sent_at"?: string,"sequence"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_invites_job_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_invites_job_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_invites_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_leak_checks": {
                  Row: {
                    "added_cylinder": string | null,"added_kg": number | null,"job_id": string,"method": string,"notes": string,"org_id": string,"performed": boolean,"recovered_cylinder": string | null,"recovered_kg": number | null,"result": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "added_cylinder"?: string | null,"added_kg"?: number | null,"job_id": string,"method"?: string,"notes"?: string,"org_id": string,"performed"?: boolean,"recovered_cylinder"?: string | null,"recovered_kg"?: number | null,"result"?: string | null
                  }
                  Update: {
                    "added_cylinder"?: string | null,"added_kg"?: number | null,"job_id"?: string,"method"?: string,"notes"?: string,"org_id"?: string,"performed"?: boolean,"recovered_cylinder"?: string | null,"recovered_kg"?: number | null,"result"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_leak_checks_added_cylinder_org_id_fkey"
      columns: ["added_cylinder","org_id"]
isOneToOne: false
      referencedRelation: "cylinder_levels"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_leak_checks_added_cylinder_org_id_fkey"
      columns: ["added_cylinder","org_id"]
isOneToOne: false
      referencedRelation: "cylinders"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_leak_checks_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_leak_checks_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_leak_checks_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "job_leak_checks_recovered_cylinder_org_id_fkey"
      columns: ["recovered_cylinder","org_id"]
isOneToOne: false
      referencedRelation: "cylinder_levels"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_leak_checks_recovered_cylinder_org_id_fkey"
      columns: ["recovered_cylinder","org_id"]
isOneToOne: false
      referencedRelation: "cylinders"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"job_parts": {
                  Row: {
                    "extra": boolean,"id": string,"job_id": string,"list": string,"material_id": string | null,"name": string,"org_id": string,"position": number,"qty": number,"raw_qty": number | null,"sku": string,"supplier": string
                  }
                  ComputedFields: never
                  Insert: {
                    "extra"?: boolean,"id"?: string,"job_id": string,"list": string,"material_id"?: string | null,"name": string,"org_id": string,"position"?: number,"qty": number,"raw_qty"?: number | null,"sku"?: string,"supplier"?: string
                  }
                  Update: {
                    "extra"?: boolean,"id"?: string,"job_id"?: string,"list"?: string,"material_id"?: string | null,"name"?: string,"org_id"?: string,"position"?: number,"qty"?: number,"raw_qty"?: number | null,"sku"?: string,"supplier"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_parts_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_parts_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_parts_material_id_org_id_fkey"
      columns: ["material_id","org_id"]
isOneToOne: false
      referencedRelation: "materials"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_parts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_quotes": {
                  Row: {
                    "job_id": string,"org_id": string,"quote": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "job_id": string,"org_id": string,"quote": number,"updated_at"?: string
                  }
                  Update: {
                    "job_id"?: string,"org_id"?: string,"quote"?: number,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_quotes_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_quotes_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_quotes_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_signoffs": {
                  Row: {
                    "absent_note": string,"client_email": string,"customer_absent": boolean,"customer_name": string,"customer_signature_file_id": string | null,"engineer_cert": string,"engineer_name": string,"engineer_person_id": string | null,"engineer_signature_file_id": string,"job_id": string,"org_id": string,"signed_at": string,"signed_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "absent_note"?: string,"client_email"?: string,"customer_absent"?: boolean,"customer_name"?: string,"customer_signature_file_id"?: string | null,"engineer_cert"?: string,"engineer_name": string,"engineer_person_id"?: string | null,"engineer_signature_file_id": string,"job_id": string,"org_id": string,"signed_at"?: string,"signed_by"?: string | null
                  }
                  Update: {
                    "absent_note"?: string,"client_email"?: string,"customer_absent"?: boolean,"customer_name"?: string,"customer_signature_file_id"?: string | null,"engineer_cert"?: string,"engineer_name"?: string,"engineer_person_id"?: string | null,"engineer_signature_file_id"?: string,"job_id"?: string,"org_id"?: string,"signed_at"?: string,"signed_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_signoffs_customer_signature_file_id_org_id_fkey"
      columns: ["customer_signature_file_id","org_id"]
isOneToOne: false
      referencedRelation: "files"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_signoffs_engineer_person_fk"
      columns: ["engineer_person_id","org_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_signoffs_engineer_signature_file_id_org_id_fkey"
      columns: ["engineer_signature_file_id","org_id"]
isOneToOne: false
      referencedRelation: "files"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_signoffs_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_signoffs_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_signoffs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_times": {
                  Row: {
                    "arrived_at": string | null,"id": string,"job_id": string,"left_at": string | null,"name": string,"org_id": string,"travel_at": string | null,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "arrived_at"?: string | null,"id"?: string,"job_id": string,"left_at"?: string | null,"name"?: string,"org_id": string,"travel_at"?: string | null,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "arrived_at"?: string | null,"id"?: string,"job_id"?: string,"left_at"?: string | null,"name"?: string,"org_id"?: string,"travel_at"?: string | null,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_times_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_times_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_times_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"job_unit_checks": {
                  Row: {
                    "amps": number | null,"checks": (string)[],"job_id": string,"notes": string,"off_coil": number | null,"on_coil": number | null,"org_id": string,"pressure": number | null,"unit_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amps"?: number | null,"checks"?: (string)[],"job_id": string,"notes"?: string,"off_coil"?: number | null,"on_coil"?: number | null,"org_id": string,"pressure"?: number | null,"unit_id": string
                  }
                  Update: {
                    "amps"?: number | null,"checks"?: (string)[],"job_id"?: string,"notes"?: string,"off_coil"?: number | null,"on_coil"?: number | null,"org_id"?: string,"pressure"?: number | null,"unit_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "job_unit_checks_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "job_unit_checks_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "job_unit_checks_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "job_unit_checks_unit_id_org_id_fkey"
      columns: ["unit_id","org_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"jobs": {
                  Row: {
                    "billing": string,"completed_at": string | null,"completion_notes": string,"contract_id": string | null,"created_at": string,"created_by": string | null,"customer_note": string,"customer_responded_at": string | null,"customer_response": string | null,"date": string | null,"deleted_at": string | null,"duration_hrs": number | null,"engineer": string,"engineer_id": string | null,"id": string,"import_id": string | null,"legacy_id": string | null,"materials_ordered": boolean,"notes": string,"org_id": string,"status": string,"sub_reply": string,"sub_reply_at": string | null,"sub_reply_note": string,"system_id": string,"time": string | null,"type": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billing"?: string,"completed_at"?: string | null,"completion_notes"?: string,"contract_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_note"?: string,"customer_responded_at"?: string | null,"customer_response"?: string | null,"date"?: string | null,"deleted_at"?: string | null,"duration_hrs"?: number | null,"engineer"?: string,"engineer_id"?: string | null,"id"?: string,"import_id"?: string | null,"legacy_id"?: string | null,"materials_ordered"?: boolean,"notes"?: string,"org_id": string,"status"?: string,"sub_reply"?: string,"sub_reply_at"?: string | null,"sub_reply_note"?: string,"system_id": string,"time"?: string | null,"type": string,"updated_at"?: string
                  }
                  Update: {
                    "billing"?: string,"completed_at"?: string | null,"completion_notes"?: string,"contract_id"?: string | null,"created_at"?: string,"created_by"?: string | null,"customer_note"?: string,"customer_responded_at"?: string | null,"customer_response"?: string | null,"date"?: string | null,"deleted_at"?: string | null,"duration_hrs"?: number | null,"engineer"?: string,"engineer_id"?: string | null,"id"?: string,"import_id"?: string | null,"legacy_id"?: string | null,"materials_ordered"?: boolean,"notes"?: string,"org_id"?: string,"status"?: string,"sub_reply"?: string,"sub_reply_at"?: string | null,"sub_reply_note"?: string,"system_id"?: string,"time"?: string | null,"type"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "jobs_contract_fk"
      columns: ["contract_id","org_id"]
isOneToOne: false
      referencedRelation: "contracts"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "jobs_engineer_fk"
      columns: ["engineer_id","org_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "jobs_import_id_fkey"
      columns: ["import_id","org_id"]
isOneToOne: false
      referencedRelation: "imports"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "jobs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "jobs_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"material_prices": {
                  Row: {
                    "chargeable": boolean,"cost": number | null,"material_id": string,"org_id": string,"sell": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "chargeable"?: boolean,"cost"?: number | null,"material_id": string,"org_id": string,"sell"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "chargeable"?: boolean,"cost"?: number | null,"material_id"?: string,"org_id"?: string,"sell"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "material_prices_material_id_org_id_fkey"
      columns: ["material_id","org_id"]
isOneToOne: false
      referencedRelation: "materials"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "material_prices_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"materials": {
                  Row: {
                    "active": boolean,"applies_to": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"id": string,"legacy_id": string | null,"name": string,"needed_when": string,"org_id": string,"qty_per": number,"sku": string,"supplier": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"applies_to"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"name": string,"needed_when"?: string,"org_id": string,"qty_per"?: number,"sku"?: string,"supplier"?: string,"updated_at"?: string
                  }
                  Update: {
                    "active"?: boolean,"applies_to"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"id"?: string,"legacy_id"?: string | null,"name"?: string,"needed_when"?: string,"org_id"?: string,"qty_per"?: number,"sku"?: string,"supplier"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "materials_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"members": {
                  Row: {
                    "created_at": string,"email": string | null,"org_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email"?: string | null,"org_id": string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"email"?: string | null,"org_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "members_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"org_plans": {
                  Row: {
                    "billing": string,"billing_email": string,"billing_name": string,"chosen_at": string | null,"created_at": string,"dd_ref": string,"dd_status": string,"extra_engineers": number,"founding_claimed_at": string | null,"founding_place": number | null,"founding_starts": string | null,"org_id": string,"paid_until": string | null,"plan": string,"status": string,"trial_ends": string,"updated_at": string,"founding_ends": string | null
                  }
                  ComputedFields: "founding_ends"
                  Insert: {
                    "billing"?: string,"billing_email"?: string,"billing_name"?: string,"chosen_at"?: string | null,"created_at"?: string,"dd_ref"?: string,"dd_status"?: string,"extra_engineers"?: number,"founding_claimed_at"?: string | null,"founding_place"?: number | null,"founding_starts"?: string | null,"org_id": string,"paid_until"?: string | null,"plan"?: string,"status"?: string,"trial_ends"?: string,"updated_at"?: string
                  }
                  Update: {
                    "billing"?: string,"billing_email"?: string,"billing_name"?: string,"chosen_at"?: string | null,"created_at"?: string,"dd_ref"?: string,"dd_status"?: string,"extra_engineers"?: number,"founding_claimed_at"?: string | null,"founding_place"?: number | null,"founding_starts"?: string | null,"org_id"?: string,"paid_until"?: string | null,"plan"?: string,"status"?: string,"trial_ends"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_plans_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "org_plans_plan_fkey"
      columns: ["plan"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["code"]
    }
                  ]
                },"org_settings": {
                  Row: {
                    "accounts_app": string,"address": string,"app_url": string,"auto_email_reports": boolean,"chase_after_days": number,"company_no": string,"default_engineer": string,"default_interval_months": number,"email": string,"email_body": string,"email_subject": string,"fgas_cert": string,"org_id": string,"payment_days": number,"phone": string,"portal_self_booking": boolean,"portal_slots_per_half": number,"qb_item": string,"qb_tax_code": string,"reminder_lead_days": number,"report_email": string,"review_gap_months": number,"review_link": string,"review_requests": boolean,"sage_no_vat_code": string,"sage_nominal": string,"sage_tax_code": string,"sms_body": string,"sms_sender": string,"sticker_design": NonNullable<Json>,"trading_as": string,"updated_at": string,"vat_no": string,"vat_registered": boolean,"warranty_years": number,"website": string,"xero_account_code": string,"xero_tax_type": string,"xero_tracking_name": string,"xero_tracking_option": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accounts_app"?: string,"address"?: string,"app_url"?: string,"auto_email_reports"?: boolean,"chase_after_days"?: number,"company_no"?: string,"default_engineer"?: string,"default_interval_months"?: number,"email"?: string,"email_body"?: string,"email_subject"?: string,"fgas_cert"?: string,"org_id": string,"payment_days"?: number,"phone"?: string,"portal_self_booking"?: boolean,"portal_slots_per_half"?: number,"qb_item"?: string,"qb_tax_code"?: string,"reminder_lead_days"?: number,"report_email"?: string,"review_gap_months"?: number,"review_link"?: string,"review_requests"?: boolean,"sage_no_vat_code"?: string,"sage_nominal"?: string,"sage_tax_code"?: string,"sms_body"?: string,"sms_sender"?: string,"sticker_design"?: NonNullable<Json>,"trading_as"?: string,"updated_at"?: string,"vat_no"?: string,"vat_registered"?: boolean,"warranty_years"?: number,"website"?: string,"xero_account_code"?: string,"xero_tax_type"?: string,"xero_tracking_name"?: string,"xero_tracking_option"?: string
                  }
                  Update: {
                    "accounts_app"?: string,"address"?: string,"app_url"?: string,"auto_email_reports"?: boolean,"chase_after_days"?: number,"company_no"?: string,"default_engineer"?: string,"default_interval_months"?: number,"email"?: string,"email_body"?: string,"email_subject"?: string,"fgas_cert"?: string,"org_id"?: string,"payment_days"?: number,"phone"?: string,"portal_self_booking"?: boolean,"portal_slots_per_half"?: number,"qb_item"?: string,"qb_tax_code"?: string,"reminder_lead_days"?: number,"report_email"?: string,"review_gap_months"?: number,"review_link"?: string,"review_requests"?: boolean,"sage_no_vat_code"?: string,"sage_nominal"?: string,"sage_tax_code"?: string,"sms_body"?: string,"sms_sender"?: string,"sticker_design"?: NonNullable<Json>,"trading_as"?: string,"updated_at"?: string,"vat_no"?: string,"vat_registered"?: boolean,"warranty_years"?: number,"website"?: string,"xero_account_code"?: string,"xero_tax_type"?: string,"xero_tracking_name"?: string,"xero_tracking_option"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "org_settings_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"orgs": {
                  Row: {
                    "created_at": string,"created_by": string | null,"id": string,"logo_url": string | null,"name": string,"slug": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"logo_url"?: string | null,"name": string,"slug"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"id"?: string,"logo_url"?: string | null,"name"?: string,"slug"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"part_catalogue": {
                  Row: {
                    "applies_to": string,"id": number,"name": string,"needed_when": string,"qty_per": number
                  }
                  ComputedFields: never
                  Insert: {
                    "applies_to"?: string,"id"?: number,"name": string,"needed_when"?: string,"qty_per"?: number
                  }
                  Update: {
                    "applies_to"?: string,"id"?: number,"name"?: string,"needed_when"?: string,"qty_per"?: number
                  }
                  Relationships: [
                    
                  ]
                },"payment_accounts": {
                  Row: {
                    "charges_enabled": boolean,"connected_by": string | null,"created_at": string,"details_submitted": boolean,"disconnected_at": string | null,"org_id": string,"stripe_account": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "charges_enabled"?: boolean,"connected_by"?: string | null,"created_at"?: string,"details_submitted"?: boolean,"disconnected_at"?: string | null,"org_id": string,"stripe_account": string,"updated_at"?: string
                  }
                  Update: {
                    "charges_enabled"?: boolean,"connected_by"?: string | null,"created_at"?: string,"details_submitted"?: boolean,"disconnected_at"?: string | null,"org_id"?: string,"stripe_account"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "payment_accounts_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"people": {
                  Row: {
                    "active": boolean,"company": string,"created_at": string,"email": string,"fgas_cert": string,"id": string,"name": string,"org_id": string,"phone": string,"sub": boolean,"updated_at": string,"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"company"?: string,"created_at"?: string,"email"?: string,"fgas_cert"?: string,"id"?: string,"name"?: string,"org_id": string,"phone"?: string,"sub"?: boolean,"updated_at"?: string,"user_id"?: string | null
                  }
                  Update: {
                    "active"?: boolean,"company"?: string,"created_at"?: string,"email"?: string,"fgas_cert"?: string,"id"?: string,"name"?: string,"org_id"?: string,"phone"?: string,"sub"?: boolean,"updated_at"?: string,"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "people_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"plans": {
                  Row: {
                    "active": boolean,"assets": number | null,"blurb": string,"code": string,"engineers": number,"extra_engineer": number,"features": (string)[],"monthly": number,"name": string,"sort": number,"yearly": number
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"assets"?: number | null,"blurb"?: string,"code": string,"engineers": number,"extra_engineer"?: number,"features"?: (string)[],"monthly": number,"name": string,"sort"?: number,"yearly": number
                  }
                  Update: {
                    "active"?: boolean,"assets"?: number | null,"blurb"?: string,"code"?: string,"engineers"?: number,"extra_engineer"?: number,"features"?: (string)[],"monthly"?: number,"name"?: string,"sort"?: number,"yearly"?: number
                  }
                  Relationships: [
                    
                  ]
                },"platform": {
                  Row: {
                    "dd_setup_url": string,"founding_monthly": number,"founding_months": number,"founding_open": boolean,"founding_places": number,"founding_plan": string,"id": boolean,"legacy_org": string | null,"require_invite": boolean,"trial_days": number,"vat_registered": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "dd_setup_url"?: string,"founding_monthly"?: number,"founding_months"?: number,"founding_open"?: boolean,"founding_places"?: number,"founding_plan"?: string,"id"?: boolean,"legacy_org"?: string | null,"require_invite"?: boolean,"trial_days"?: number,"vat_registered"?: boolean
                  }
                  Update: {
                    "dd_setup_url"?: string,"founding_monthly"?: number,"founding_months"?: number,"founding_open"?: boolean,"founding_places"?: number,"founding_plan"?: string,"id"?: boolean,"legacy_org"?: string | null,"require_invite"?: boolean,"trial_days"?: number,"vat_registered"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "platform_founding_plan_fkey"
      columns: ["founding_plan"]
isOneToOne: false
      referencedRelation: "plans"
      referencedColumns: ["code"]
    },{
      foreignKeyName: "platform_legacy_org_fkey"
      columns: ["legacy_org"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"platform_admins": {
                  Row: {
                    "user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "user_id": string
                  }
                  Update: {
                    "user_id"?: string
                  }
                  Relationships: [
                    
                  ]
                },"portal_invites": {
                  Row: {
                    "client_id": string,"code": string,"created_at": string,"created_by": string | null,"email": string,"expires_at": string,"org_id": string,"used_at": string | null,"used_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"code": string,"created_at"?: string,"created_by"?: string | null,"email"?: string,"expires_at"?: string,"org_id": string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Update: {
                    "client_id"?: string,"code"?: string,"created_at"?: string,"created_by"?: string | null,"email"?: string,"expires_at"?: string,"org_id"?: string,"used_at"?: string | null,"used_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_invites_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "portal_invites_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"portal_notices": {
                  Row: {
                    "fingerprint": string,"job_id": string,"sent_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "fingerprint": string,"job_id": string,"sent_at"?: string
                  }
                  Update: {
                    "fingerprint"?: string,"job_id"?: string,"sent_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_notices_job_id_fkey"
      columns: ["job_id"]
isOneToOne: true
      referencedRelation: "jobs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "portal_notices_job_id_fkey"
      columns: ["job_id"]
isOneToOne: true
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id"]
    }
                  ]
                },"portal_users": {
                  Row: {
                    "client_id": string,"created_at": string,"email": string,"org_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"email"?: string,"org_id": string,"user_id": string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"email"?: string,"org_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "portal_users_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "portal_users_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"price_list": {
                  Row: {
                    "callout_charge": number | null,"labour_additional": number | null,"labour_first": number | null,"labour_hourly": number | null,"leak_check_charge": number | null,"org_id": string,"refrigerant_per_kg": number | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "callout_charge"?: number | null,"labour_additional"?: number | null,"labour_first"?: number | null,"labour_hourly"?: number | null,"leak_check_charge"?: number | null,"org_id": string,"refrigerant_per_kg"?: number | null,"updated_at"?: string
                  }
                  Update: {
                    "callout_charge"?: number | null,"labour_additional"?: number | null,"labour_first"?: number | null,"labour_hourly"?: number | null,"leak_check_charge"?: number | null,"org_id"?: string,"refrigerant_per_kg"?: number | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "price_list_org_id_fkey"
      columns: ["org_id"]
isOneToOne: true
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"report_sends": {
                  Row: {
                    "id": string,"org_id": string,"report_id": string,"sent_at": string,"sent_by": string | null,"sent_to": string,"via": string
                  }
                  ComputedFields: never
                  Insert: {
                    "id"?: string,"org_id": string,"report_id": string,"sent_at"?: string,"sent_by"?: string | null,"sent_to"?: string,"via": string
                  }
                  Update: {
                    "id"?: string,"org_id"?: string,"report_id"?: string,"sent_at"?: string,"sent_by"?: string | null,"sent_to"?: string,"via"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_sends_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "report_sends_report_id_org_id_fkey"
      columns: ["report_id","org_id"]
isOneToOne: false
      referencedRelation: "service_reports"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"review_requests": {
                  Row: {
                    "client_id": string,"email": string,"id": string,"job_id": string | null,"org_id": string,"sent_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"email"?: string,"id"?: string,"job_id"?: string | null,"org_id": string,"sent_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"email"?: string,"id"?: string,"job_id"?: string | null,"org_id"?: string,"sent_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "review_requests_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "review_requests_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "review_requests_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "review_requests_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"service_reports": {
                  Row: {
                    "hash": string,"id": string,"issued_at": string,"issued_by": string | null,"job_id": string,"org_id": string,"pdf_file_id": string,"ref": string,"rev": number
                  }
                  ComputedFields: never
                  Insert: {
                    "hash": string,"id"?: string,"issued_at"?: string,"issued_by"?: string | null,"job_id": string,"org_id": string,"pdf_file_id": string,"ref": string,"rev": number
                  }
                  Update: {
                    "hash"?: string,"id"?: string,"issued_at"?: string,"issued_by"?: string | null,"job_id"?: string,"org_id"?: string,"pdf_file_id"?: string,"ref"?: string,"rev"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_reports_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "service_reports_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "service_reports_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_reports_pdf_file_id_org_id_fkey"
      columns: ["pdf_file_id","org_id"]
isOneToOne: false
      referencedRelation: "files"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"service_requests": {
                  Row: {
                    "client_id": string,"created_at": string,"created_by": string | null,"id": string,"job_id": string | null,"kind": string,"message": string,"notified_at": string | null,"org_id": string,"preferred": string,"reply": string,"status": string,"system_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "client_id": string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"job_id"?: string | null,"kind"?: string,"message"?: string,"notified_at"?: string | null,"org_id": string,"preferred"?: string,"reply"?: string,"status"?: string,"system_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "client_id"?: string,"created_at"?: string,"created_by"?: string | null,"id"?: string,"job_id"?: string | null,"kind"?: string,"message"?: string,"notified_at"?: string | null,"org_id"?: string,"preferred"?: string,"reply"?: string,"status"?: string,"system_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "service_requests_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "service_requests_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "service_requests_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "service_requests_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "service_requests_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"site_records": {
                  Row: {
                    "author": string,"created_at": string,"created_by": string | null,"date": string,"id": string,"job_id": string | null,"kind": string,"legacy_id": string | null,"org_id": string,"photo_file_ids": (string)[],"system_id": string,"text": string,"unit_id": string | null,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author"?: string,"created_at"?: string,"created_by"?: string | null,"date"?: string,"id"?: string,"job_id"?: string | null,"kind": string,"legacy_id"?: string | null,"org_id": string,"photo_file_ids"?: (string)[],"system_id": string,"text"?: string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Update: {
                    "author"?: string,"created_at"?: string,"created_by"?: string | null,"date"?: string,"id"?: string,"job_id"?: string | null,"kind"?: string,"legacy_id"?: string | null,"org_id"?: string,"photo_file_ids"?: (string)[],"system_id"?: string,"text"?: string,"unit_id"?: string | null,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "site_records_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "site_records_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "site_records_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "site_records_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "site_records_unit_id_org_id_fkey"
      columns: ["unit_id","org_id"]
isOneToOne: false
      referencedRelation: "units"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"sms_log": {
                  Row: {
                    "body": string,"client_id": string | null,"id": string,"job_id": string | null,"kind": string,"org_id": string,"provider_id": string,"sent": boolean,"sent_at": string,"sent_by": string | null,"sent_to": string,"system_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_id"?: string | null,"id"?: string,"job_id"?: string | null,"kind": string,"org_id": string,"provider_id"?: string,"sent"?: boolean,"sent_at"?: string,"sent_by"?: string | null,"sent_to": string,"system_id"?: string | null
                  }
                  Update: {
                    "body"?: string,"client_id"?: string | null,"id"?: string,"job_id"?: string | null,"kind"?: string,"org_id"?: string,"provider_id"?: string,"sent"?: boolean,"sent_at"?: string,"sent_by"?: string | null,"sent_to"?: string,"system_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sms_log_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "sms_log_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "sms_log_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "sms_log_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sms_log_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"sticker_batches": {
                  Row: {
                    "created_at": string,"created_by": string | null,"design": NonNullable<Json>,"id": string,"note": string,"org_id": string,"quantity": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"design"?: NonNullable<Json>,"id"?: string,"note"?: string,"org_id": string,"quantity": number
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"design"?: NonNullable<Json>,"id"?: string,"note"?: string,"org_id"?: string,"quantity"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "sticker_batches_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"sticker_reservations": {
                  Row: {
                    "batch_id": string | null,"code": string,"org_id": string,"reserved_at": string,"reserved_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "batch_id"?: string | null,"code": string,"org_id": string,"reserved_at"?: string,"reserved_by"?: string | null
                  }
                  Update: {
                    "batch_id"?: string | null,"code"?: string,"org_id"?: string,"reserved_at"?: string,"reserved_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "sticker_reservations_batch_id_fkey"
      columns: ["batch_id","org_id"]
isOneToOne: false
      referencedRelation: "sticker_batches"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "sticker_reservations_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"sub_charges": {
                  Row: {
                    "amount": number,"created_at": string,"decided_at": string | null,"decided_by": string | null,"id": string,"job_id": string,"note": string,"org_id": string,"person_id": string,"reply": string,"status": string,"submitted_at": string,"their_ref": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "amount": number,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"job_id": string,"note"?: string,"org_id": string,"person_id": string,"reply"?: string,"status"?: string,"submitted_at"?: string,"their_ref"?: string,"updated_at"?: string
                  }
                  Update: {
                    "amount"?: number,"created_at"?: string,"decided_at"?: string | null,"decided_by"?: string | null,"id"?: string,"job_id"?: string,"note"?: string,"org_id"?: string,"person_id"?: string,"reply"?: string,"status"?: string,"submitted_at"?: string,"their_ref"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sub_charges_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "jobs"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "sub_charges_job_id_org_id_fkey"
      columns: ["job_id","org_id"]
isOneToOne: false
      referencedRelation: "refrigerant_log"
      referencedColumns: ["job_id","org_id"]
    },{
      foreignKeyName: "sub_charges_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sub_charges_person_id_org_id_fkey"
      columns: ["person_id","org_id"]
isOneToOne: false
      referencedRelation: "people"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"systems": {
                  Row: {
                    "access_notes": string,"added_charge_kg": number | null,"client_id": string,"commissioned_by": string,"created_at": string,"created_by": string | null,"deleted_at": string | null,"factory_charge_kg": number | null,"gwp": number | null,"hermetic": boolean,"id": string,"import_id": string | null,"inactive": boolean,"install_date": string | null,"leak_detection": boolean,"legacy_id": string | null,"name": string,"notes": string,"org_id": string,"refrigerant": string,"service_interval_months": number | null,"site_address": string,"site_postcode": string,"updated_at": string,"warranty_years": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "access_notes"?: string,"added_charge_kg"?: number | null,"client_id": string,"commissioned_by"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"factory_charge_kg"?: number | null,"gwp"?: number | null,"hermetic"?: boolean,"id"?: string,"import_id"?: string | null,"inactive"?: boolean,"install_date"?: string | null,"leak_detection"?: boolean,"legacy_id"?: string | null,"name": string,"notes"?: string,"org_id": string,"refrigerant"?: string,"service_interval_months"?: number | null,"site_address"?: string,"site_postcode"?: string,"updated_at"?: string,"warranty_years"?: number | null
                  }
                  Update: {
                    "access_notes"?: string,"added_charge_kg"?: number | null,"client_id"?: string,"commissioned_by"?: string,"created_at"?: string,"created_by"?: string | null,"deleted_at"?: string | null,"factory_charge_kg"?: number | null,"gwp"?: number | null,"hermetic"?: boolean,"id"?: string,"import_id"?: string | null,"inactive"?: boolean,"install_date"?: string | null,"leak_detection"?: boolean,"legacy_id"?: string | null,"name"?: string,"notes"?: string,"org_id"?: string,"refrigerant"?: string,"service_interval_months"?: number | null,"site_address"?: string,"site_postcode"?: string,"updated_at"?: string,"warranty_years"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "systems_client_id_org_id_fkey"
      columns: ["client_id","org_id"]
isOneToOne: false
      referencedRelation: "clients"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "systems_import_id_fkey"
      columns: ["import_id","org_id"]
isOneToOne: false
      referencedRelation: "imports"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "systems_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"units": {
                  Row: {
                    "asset_no": number,"capacity_kw": number | null,"condensate_pump": boolean,"controller": string | null,"created_at": string,"created_by": string | null,"filter_type": string | null,"from_sticker": boolean,"id": string,"import_id": string | null,"indoor_type": string | null,"location": string,"manufacturer": string,"model": string,"notes": string,"org_id": string,"role": string,"serial": string,"sticker_code": string,"system_id": string,"updated_at": string,"warranty_end": string | null,"warranty_ref": string,"warranty_registered": boolean
                  }
                  ComputedFields: never
                  Insert: {
                    "asset_no": number,"capacity_kw"?: number | null,"condensate_pump"?: boolean,"controller"?: string | null,"created_at"?: string,"created_by"?: string | null,"filter_type"?: string | null,"from_sticker"?: boolean,"id"?: string,"import_id"?: string | null,"indoor_type"?: string | null,"location"?: string,"manufacturer"?: string,"model"?: string,"notes"?: string,"org_id": string,"role": string,"serial"?: string,"sticker_code": string,"system_id": string,"updated_at"?: string,"warranty_end"?: string | null,"warranty_ref"?: string,"warranty_registered"?: boolean
                  }
                  Update: {
                    "asset_no"?: number,"capacity_kw"?: number | null,"condensate_pump"?: boolean,"controller"?: string | null,"created_at"?: string,"created_by"?: string | null,"filter_type"?: string | null,"from_sticker"?: boolean,"id"?: string,"import_id"?: string | null,"indoor_type"?: string | null,"location"?: string,"manufacturer"?: string,"model"?: string,"notes"?: string,"org_id"?: string,"role"?: string,"serial"?: string,"sticker_code"?: string,"system_id"?: string,"updated_at"?: string,"warranty_end"?: string | null,"warranty_ref"?: string,"warranty_registered"?: boolean
                  }
                  Relationships: [
                    {
      foreignKeyName: "units_import_id_fkey"
      columns: ["import_id","org_id"]
isOneToOne: false
      referencedRelation: "imports"
      referencedColumns: ["id","org_id"]
    },{
      foreignKeyName: "units_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "units_system_id_org_id_fkey"
      columns: ["system_id","org_id"]
isOneToOne: false
      referencedRelation: "systems"
      referencedColumns: ["id","org_id"]
    }
                  ]
                },"waitlist": {
                  Row: {
                    "business": string,"created_at": string,"current_system": string | null,"email": string,"engineers": string | null,"id": string,"name": string,"source": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "business": string,"created_at"?: string,"current_system"?: string | null,"email": string,"engineers"?: string | null,"id"?: string,"name": string,"source"?: string | null
                  }
                  Update: {
                    "business"?: string,"created_at"?: string,"current_system"?: string | null,"email"?: string,"engineers"?: string | null,"id"?: string,"name"?: string,"source"?: string | null
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "cylinder_levels": {
                  Row: {
                    "code": string,"created_at": string,"created_by": string | null,"holder": string,"id": string,"kind": string,"notes": string,"org_id": string,"received_on": string,"recovered_kg": number | null,"refrigerant": string,"returned_on": string | null,"size_kg": number,"status": string,"supplier": string,"updated_at": string,"used_kg": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "code"?: string | null,"created_at"?: string | null,"created_by"?: string | null,"holder"?: string | null,"id"?: string | null,"kind"?: string | null,"notes"?: string | null,"org_id"?: string | null,"received_on"?: string | null,"recovered_kg"?: never,"refrigerant"?: string | null,"returned_on"?: string | null,"size_kg"?: number | null,"status"?: string | null,"supplier"?: string | null,"updated_at"?: string | null,"used_kg"?: never
                         }
                        Update: {
                           "code"?: string | null,"created_at"?: string | null,"created_by"?: string | null,"holder"?: string | null,"id"?: string | null,"kind"?: string | null,"notes"?: string | null,"org_id"?: string | null,"received_on"?: string | null,"recovered_kg"?: never,"refrigerant"?: string | null,"returned_on"?: string | null,"size_kg"?: number | null,"status"?: string | null,"supplier"?: string | null,"updated_at"?: string | null,"used_kg"?: never
                         }
                        Relationships: [
                    {
      foreignKeyName: "cylinders_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                },"refrigerant_log": {
                  Row: {
                    "client_name": string,"cylinder_id": string | null,"date": string | null,"engineer": string,"job_id": string,"job_type": string,"kg": number | null,"kind": string | null,"org_id": string,"refrigerant": string,"site_postcode": string,"system_id": string,"system_name": string
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "jobs_org_id_fkey"
      columns: ["org_id"]
isOneToOne: false
      referencedRelation: "orgs"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_portal_invite":
{ Args: { "p_code": string }; Returns: string
                           },
"account_deletion_plan":
{ Args: Record<PropertyKey, never>; Returns: {
              "name": string,"org_id": string
            }[]
                           },
"accounts_connection":
{ Args: { "p_org": string }; Returns: {
              "connected_at": string,"last_error": string,"last_sync_at": string,"system": string,"tenant_id": string,"tenant_name": string
            }[]
                           },
"apply_tenant_rules":
{ Args: { "p_access": string,"p_delete_by"?: string,"p_table": string }; Returns: undefined
                           },
"bill_contract":
{ Args: { "p_contract": string,"p_payment_days"?: number,"p_vat": boolean }; Returns: number
                           },
"bill_due_contracts":
{ Args: { "p_org": string }; Returns: number
                           },
"book_contract_visits":
{ Args: { "p_contract": string }; Returns: number
                           },
"calendar_ics":
{ Args: { "p_base"?: string,"p_token": string }; Returns: string
                           },
"calendar_link":
{ Args: { "p_new"?: boolean,"p_org": string,"p_person"?: string }; Returns: string
                           },
"can_use_doc":
{ Args: { "p_col": string,"p_org": string }; Returns: boolean
                           },
"cancel_contract":
{ Args: { "p_contract": string }; Returns: string[]
                           },
"cancel_plan":
{ Args: { "p_org": string }; Returns: undefined
                           },
"check_engineer_room":
{ Args: { "p_except": string,"p_org": string }; Returns: undefined
                           },
"choose_plan":
{ Args: { "p_billing": string,"p_email": string,"p_extra": number,"p_name": string,"p_org": string,"p_plan": string }; Returns: undefined
                           },
"claim_review_request":
{ Args: { "p_email": string,"p_job": string }; Returns: {
              "business": string,"contact": string,"link": string
            }[]
                           },
"clock":
{ Args: { "p_at": string,"p_job": string,"p_name": string,"p_stage": string }; Returns: undefined
                           },
"complete_job":
{ Args: { "p": Json,"p_job": string }; Returns: undefined
                           },
"count_import":
{ Args: { "p_clients": number,"p_import": string,"p_jobs": number,"p_systems": number,"p_units": number }; Returns: undefined
                           },
"create_business":
{ Args: { "p_code"?: string,"p_name": string }; Returns: string
                           },
"create_invite":
{ Args: { "p_email"?: string,"p_org"?: string }; Returns: string
                           },
"create_invoice":
{ Args: { "p_auto"?: boolean,"p_client": string,"p_date": string,"p_due_date": string,"p_job": string,"p_lines": Json,"p_org": string,"p_reference": string,"p_vat": boolean }; Returns: string
                           },
"create_portal_invite":
{ Args: { "p_client": string,"p_email"?: string }; Returns: string
                           },
"create_sticker_batch":
{ Args: { "p_count": number,"p_design": Json,"p_note"?: string,"p_org": string }; Returns: string
                           },
"dd_requested":
{ Args: { "p_org": string }; Returns: undefined
                           },
"delete_account_for":
{ Args: { "p_user": string }; Returns: string[]
                           },
"delete_business_for":
{ Args: { "p_org": string,"p_user": string }; Returns: undefined
                           },
"deletion_plan_for":
{ Args: { "p_user": string }; Returns: {
              "name": string,"org_id": string
            }[]
                           },
"diary_status":
{ Args: { "p_org": string }; Returns: {
              "error": string,"synced_at": string,"user_id": string
            }[]
                           },
"form_attempt":
{ Args: { "p_form": string }; Returns: boolean
                           },
"form_junk":
{ Args: { "p": (string)[] }; Returns: boolean
                           },
"founding_applies":
{ Args: { "o": Omit<Database["public"]['Tables']["org_plans"]['Row'], Database["public"]['Tables']["org_plans"]['ComputedFields']>,"p_on": string }; Returns: boolean
                           },
"founding_ends":
{ Args: { "o": Omit<Database["public"]['Tables']["org_plans"]['Row'], Database["public"]['Tables']["org_plans"]['ComputedFields']> }; Returns: string
                           },
"founding_left":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"ics_text":
{ Args: { "t": string }; Returns: string
                           },
"import_rows":
{ Args: { "p_file": string,"p_import": string,"p_org": string,"p_rows": Json }; Returns: Json
                           },
"invite_info":
{ Args: { "p_code": string }; Returns: {
              "email": string,"joins": boolean,"name": string,"org_name": string,"valid": boolean
            }[]
                           },
"invite_person":
{ Args: { "p_person": string }; Returns: string
                           },
"invoice_for_payment":
{ Args: { "p_token": string }; Returns: {
              "business": string,"can_pay": boolean,"client": string,"due": number,"gross": number,"invoice_id": string,"number": string,"org_id": string,"paid": number,"stripe_account": string
            }[]
                           },
"invoice_gross":
{ Args: { "p_invoice": string }; Returns: number
                           },
"invoice_in_accounts":
{ Args: { "p_id": string,"p_org": string,"p_system": string,"p_tenant": string }; Returns: boolean
                           },
"is_member":
{ Args: { "p_org": string }; Returns: boolean
                           },
"is_owner":
{ Args: { "p_org": string }; Returns: boolean
                           },
"is_platform_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_portal_user":
{ Args: { "p_client": string }; Returns: boolean
                           },
"is_sub":
{ Args: { "p_org": string }; Returns: boolean
                           },
"issue_report":
{ Args: { "p_hash": string,"p_job": string,"p_path": string,"p_ref": string,"p_rev": number,"p_size": number }; Returns: {
              "hash": string,
"id": string,
"issued_at": string,
"issued_by": string | null,
"job_id": string,
"org_id": string,
"pdf_file_id": string,
"ref": string,
"rev": number
            }
                          SetofOptions: {
        from: "*"
        to: "service_reports"
        isOneToOne: true
        isSetofReturn: false
      } },
"join_business":
{ Args: { "p_code": string }; Returns: string
                           },
"join_waitlist":
{ Args: { "p_business": string,"p_current_system"?: string,"p_email": string,"p_engineers"?: string,"p_name": string,"p_source"?: string,"p_website"?: string }; Returns: Json
                           },
"learn_equipment":
{ Args: { "p_capacity": number,"p_charge": number,"p_indoor_type": string,"p_manufacturer": string,"p_model": string,"p_org": string,"p_refrigerant": string,"p_role": string }; Returns: undefined
                           },
"make_owner":
{ Args: { "p_org": string,"p_user": string }; Returns: undefined
                           },
"mark_parts_ordered":
{ Args: { "p_job": string,"p_parts": Json }; Returns: undefined
                           },
"my_founding":
{ Args: { "p_org": string }; Returns: {
              "amount_now": number,"ends": string,"monthly": number,"months": number,"open": boolean,"place": number,"places": number,"places_left": number,"plan": string
            }[]
                           },
"my_org_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_owned_org_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"my_person":
{ Args: { "p_org": string }; Returns: string
                           },
"my_portals":
{ Args: Record<PropertyKey, never>; Returns: {
              "client_id": string,"client_name": string,"logo_url": string,"org_id": string,"org_name": string
            }[]
                           },
"my_sub_org_ids":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"org_can_add":
{ Args: { "p_org": string }; Returns: boolean
                           },
"org_limits":
{ Args: { "p_org": string }; Returns: Record<string, unknown>
                           },
"org_public":
{ Args: { "p_slug": string }; Returns: {
              "logo_url": string,"name": string,"slug": string
            }[]
                           },
"payment_status":
{ Args: { "p_org": string }; Returns: {
              "charges_enabled": boolean,"connected": boolean,"details_submitted": boolean
            }[]
                           },
"plan_amount":
{ Args: { "o": Omit<Database["public"]['Tables']["org_plans"]['Row'], Database["public"]['Tables']["org_plans"]['ComputedFields']>,"p_on": string }; Returns: number
                           },
"plan_has":
{ Args: { "p_feature": string,"p_org": string }; Returns: boolean
                           },
"plan_is_live":
{ Args: { "p_org": string }; Returns: boolean
                           },
"platform_businesses":
{ Args: Record<PropertyKey, never>; Returns: {
              "amount": number,"assets": number,"billing": string,"billing_email": string,"billing_name": string,"chosen_at": string,"created_at": string,"dd_ref": string,"dd_status": string,"engineers": number,"extra_engineers": number,"founding_amount": number,"founding_ends": string,"founding_place": number,"founding_starts": string,"name": string,"normal_amount": number,"org_id": string,"owner_email": string,"paid_until": string,"plan": string,"plan_name": string,"status": string,"subcontractors": number,"trial_ends": string
            }[]
                           },
"platform_set_plan":
{ Args: { "p": Json,"p_org": string }; Returns: undefined
                           },
"portal_can_read":
{ Args: { "p_path": string }; Returns: boolean
                           },
"portal_invite_info":
{ Args: { "p_code": string }; Returns: {
              "client_name": string,"email": string,"org_name": string,"valid": boolean
            }[]
                           },
"portal_overview":
{ Args: { "p_client": string }; Returns: Json
                           },
"portal_request":
{ Args: { "p_client": string,"p_kind": string,"p_message": string,"p_preferred"?: string,"p_slot_date"?: string,"p_slot_part"?: string,"p_system": string }; Returns: Json
                           },
"portal_respond":
{ Args: { "p_job": string,"p_note"?: string,"p_response": string }; Returns: undefined
                           },
"portal_slots":
{ Args: { "p_client": string }; Returns: {
              "day": string,"part": string
            }[]
                           },
"portal_withdraw":
{ Args: { "p_request": string }; Returns: undefined
                           },
"record_card_payment":
{ Args: { "p_amount": number,"p_currency": string,"p_invoice": string,"p_session": string }; Returns: boolean
                           },
"release_stale_founding":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"renew_contract":
{ Args: { "p_contract": string }; Returns: string
                           },
"replace_busy_blocks":
{ Args: { "p_blocks": Json,"p_claim": string,"p_link": string }; Returns: undefined
                           },
"request_demo":
{ Args: { "p_best_time"?: string,"p_business": string,"p_email": string,"p_engineers"?: string,"p_name": string,"p_notes"?: string,"p_phone"?: string,"p_source"?: string,"p_website"?: string }; Returns: Json
                           },
"require_feature":
{ Args: { "p_feature": string,"p_org": string }; Returns: undefined
                           },
"reserve_email":
{ Args: { "p_kind": string,"p_limit": number,"p_org": string,"p_report": string,"p_subject": string,"p_to": (string)[],"p_user": string }; Returns: string
                           },
"reserve_sms":
{ Args: { "p_body": string,"p_client": string,"p_job": string,"p_kind": string,"p_limit": number,"p_org": string,"p_system": string,"p_to": string,"p_user": string }; Returns: string
                           },
"reserve_stickers":
{ Args: { "p_count": number,"p_org": string }; Returns: string[]
                           },
"save_contract":
{ Args: { "p_billing": string,"p_contract": Json,"p_org": string,"p_price": number,"p_systems": (string)[] }; Returns: Json
                           },
"save_invoice":
{ Args: { "p_date": string,"p_due_date": string,"p_invoice": string,"p_lines": Json,"p_reference": string,"p_vat": boolean }; Returns: undefined
                           },
"set_invoice_counter":
{ Args: { "p_next": number,"p_org": string,"p_prefix": string }; Returns: undefined
                           },
"settle_founding":
{ Args: { "p_org": string }; Returns: boolean
                           },
"slugify":
{ Args: { "p": string }; Returns: string
                           },
"start_import":
{ Args: { "p_file": string,"p_org": string }; Returns: string
                           },
"sub_client_ok":
{ Args: { "p_client": string }; Returns: boolean
                           },
"sub_file_ok":
{ Args: { "p_file": string }; Returns: boolean
                           },
"sub_job_ok":
{ Args: { "p_job": string }; Returns: boolean
                           },
"sub_path_ok":
{ Args: { "p_name": string }; Returns: boolean
                           },
"sub_reply":
{ Args: { "p_accept": boolean,"p_job": string,"p_note"?: string }; Returns: undefined
                           },
"sub_rule":
{ Args: { "p_add"?: boolean,"p_pred": string,"p_table": string }; Returns: undefined
                           },
"sub_system_ok":
{ Args: { "p_system": string }; Returns: boolean
                           },
"sync_client_plan":
{ Args: { "p_client": string }; Returns: undefined
                           },
"uk_today":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"undo_import":
{ Args: { "p_import": string }; Returns: undefined
                           },
"unique_slug":
{ Args: { "p": string,"p_org"?: string }; Returns: string
                           },
"update_business":
{ Args: { "p_logo_url": string,"p_name": string,"p_org": string,"p_slug": string }; Returns: string
                           }
          }
          Enums: {
            [_ in never]: never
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
            
          }
        }
} as const
