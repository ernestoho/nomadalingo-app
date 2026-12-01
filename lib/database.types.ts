// Database types for the NomadaLingo Supabase project.
// Regenerate with: npx supabase gen types typescript --db-url <local> --schema public
// (or --project-id <ref> once the 2.0 migrations are applied to the hosted project)


export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "audit_log": {
                  Row: {
                    "action": string,"actor_id": string | null,"created_at": string,"detail": NonNullable<Json>,"id": number,"target_id": string | null,"target_kind": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"target_id"?: string | null,"target_kind": string
                  }
                  Update: {
                    "action"?: string,"actor_id"?: string | null,"created_at"?: string,"detail"?: NonNullable<Json>,"id"?: never,"target_id"?: string | null,"target_kind"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "audit_log_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"chat_requests": {
                  Row: {
                    "created_at": string,"id": string,"recipient_id": string,"resolved_at": string | null,"sender_id": string,"status": Database["public"]['Enums']["chat_request_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"recipient_id": string,"resolved_at"?: string | null,"sender_id": string,"status"?: Database["public"]['Enums']["chat_request_status"]
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"recipient_id"?: string,"resolved_at"?: string | null,"sender_id"?: string,"status"?: Database["public"]['Enums']["chat_request_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "chat_requests_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "chat_requests_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "accepted_request_id": string,"created_at": string,"id": string,"last_message_at": string | null,"participant_high_id": string,"participant_low_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "accepted_request_id": string,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"participant_high_id": string,"participant_low_id": string
                  }
                  Update: {
                    "accepted_request_id"?: string,"created_at"?: string,"id"?: string,"last_message_at"?: string | null,"participant_high_id"?: string,"participant_low_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_accepted_request_id_fkey"
      columns: ["accepted_request_id"]
isOneToOne: false
      referencedRelation: "chat_requests"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_participant_high_id_fkey"
      columns: ["participant_high_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_participant_low_id_fkey"
      columns: ["participant_low_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_attendance": {
                  Row: {
                    "checked_in_at": string,"checked_in_by": string | null,"event_id": string,"method": Database["public"]['Enums']["attendance_method"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_in_at"?: string,"checked_in_by"?: string | null,"event_id": string,"method"?: Database["public"]['Enums']["attendance_method"],"user_id": string
                  }
                  Update: {
                    "checked_in_at"?: string,"checked_in_by"?: string | null,"event_id"?: string,"method"?: Database["public"]['Enums']["attendance_method"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_attendance_checked_in_by_fkey"
      columns: ["checked_in_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_attendance_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_attendance_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_optins": {
                  Row: {
                    "created_at": string,"discoverable": boolean,"event_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"discoverable"?: boolean,"event_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"discoverable"?: boolean,"event_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_optins_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_optins_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_rsvps": {
                  Row: {
                    "created_at": string,"event_id": string,"hold_expires_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"hold_expires_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"hold_expires_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_rsvps_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_rsvps_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_series": {
                  Row: {
                    "cadence": string,"created_at": string,"created_by": string | null,"default_capacity": number,"description_en": string,"description_es": string,"duration_minutes": number | null,"format": Database["public"]['Enums']["event_format"],"id": string,"languages": (string)[],"level": Database["public"]['Enums']["event_level"],"start_time": string | null,"timezone": string,"title_en": string,"title_es": string,"updated_at": string,"venue_id": string | null,"weekday": number | null
                  }
                  ComputedFields: never
                  Insert: {
                    "cadence"?: string,"created_at"?: string,"created_by"?: string | null,"default_capacity"?: number,"description_en"?: string,"description_es"?: string,"duration_minutes"?: number | null,"format"?: Database["public"]['Enums']["event_format"],"id"?: string,"languages"?: (string)[],"level"?: Database["public"]['Enums']["event_level"],"start_time"?: string | null,"timezone"?: string,"title_en": string,"title_es": string,"updated_at"?: string,"venue_id"?: string | null,"weekday"?: number | null
                  }
                  Update: {
                    "cadence"?: string,"created_at"?: string,"created_by"?: string | null,"default_capacity"?: number,"description_en"?: string,"description_es"?: string,"duration_minutes"?: number | null,"format"?: Database["public"]['Enums']["event_format"],"id"?: string,"languages"?: (string)[],"level"?: Database["public"]['Enums']["event_level"],"start_time"?: string | null,"timezone"?: string,"title_en"?: string,"title_es"?: string,"updated_at"?: string,"venue_id"?: string | null,"weekday"?: number | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_series_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_series_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"event_staff": {
                  Row: {
                    "created_at": string,"event_id": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"role": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_staff_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_staff_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"event_waitlist": {
                  Row: {
                    "created_at": string,"event_id": string,"id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"event_id": string,"id"?: never,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"event_id"?: string,"id"?: never,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "event_waitlist_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "event_waitlist_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"events": {
                  Row: {
                    "area": string,"cancel_reason_en": string,"cancel_reason_es": string,"cancelled_at": string | null,"capacity": number,"cost_dop": number | null,"cost_note_en": string,"cost_note_es": string,"created_at": string,"created_by": string | null,"description_en": string,"description_es": string,"ends_at": string,"format": Database["public"]['Enums']["event_format"],"id": string,"languages": (string)[],"level": Database["public"]['Enums']["event_level"],"location_name": string,"public_slug": string | null,"published": boolean,"rsvp_count": number,"series_id": string | null,"starts_at": string,"title_en": string,"title_es": string,"updated_at": string,"venue_id": string | null,"visibility": Database["public"]['Enums']["event_visibility"]
                  }
                  ComputedFields: never
                  Insert: {
                    "area"?: string,"cancel_reason_en"?: string,"cancel_reason_es"?: string,"cancelled_at"?: string | null,"capacity"?: number,"cost_dop"?: number | null,"cost_note_en"?: string,"cost_note_es"?: string,"created_at"?: string,"created_by"?: string | null,"description_en"?: string,"description_es"?: string,"ends_at": string,"format"?: Database["public"]['Enums']["event_format"],"id"?: string,"languages"?: (string)[],"level"?: Database["public"]['Enums']["event_level"],"location_name"?: string,"public_slug"?: string | null,"published"?: boolean,"rsvp_count"?: number,"series_id"?: string | null,"starts_at": string,"title_en": string,"title_es": string,"updated_at"?: string,"venue_id"?: string | null,"visibility"?: Database["public"]['Enums']["event_visibility"]
                  }
                  Update: {
                    "area"?: string,"cancel_reason_en"?: string,"cancel_reason_es"?: string,"cancelled_at"?: string | null,"capacity"?: number,"cost_dop"?: number | null,"cost_note_en"?: string,"cost_note_es"?: string,"created_at"?: string,"created_by"?: string | null,"description_en"?: string,"description_es"?: string,"ends_at"?: string,"format"?: Database["public"]['Enums']["event_format"],"id"?: string,"languages"?: (string)[],"level"?: Database["public"]['Enums']["event_level"],"location_name"?: string,"public_slug"?: string | null,"published"?: boolean,"rsvp_count"?: number,"series_id"?: string | null,"starts_at"?: string,"title_en"?: string,"title_es"?: string,"updated_at"?: string,"venue_id"?: string | null,"visibility"?: Database["public"]['Enums']["event_visibility"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "events_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_series_id_fkey"
      columns: ["series_id"]
isOneToOne: false
      referencedRelation: "event_series"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "events_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                },"messages": {
                  Row: {
                    "body": string,"client_id": string,"conversation_id": string,"created_at": string,"deleted_at": string | null,"id": string,"sender_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"client_id": string,"conversation_id": string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"sender_id": string
                  }
                  Update: {
                    "body"?: string,"client_id"?: string,"conversation_id"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: string,"sender_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notification_outbox": {
                  Row: {
                    "attempts": number,"broadcast_id": string | null,"created_at": string,"event_id": string | null,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"last_error": string | null,"locale": string,"payload": NonNullable<Json>,"sent_at": string | null,"state": Database["public"]['Enums']["notification_state"],"user_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"broadcast_id"?: string | null,"created_at"?: string,"event_id"?: string | null,"id"?: string,"kind": Database["public"]['Enums']["notification_kind"],"last_error"?: string | null,"locale"?: string,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"state"?: Database["public"]['Enums']["notification_state"],"user_id"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"broadcast_id"?: string | null,"created_at"?: string,"event_id"?: string | null,"id"?: string,"kind"?: Database["public"]['Enums']["notification_kind"],"last_error"?: string | null,"locale"?: string,"payload"?: NonNullable<Json>,"sent_at"?: string | null,"state"?: Database["public"]['Enums']["notification_state"],"user_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "notification_outbox_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notification_outbox_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "adult_confirmed_at": string | null,"avatar_path": string | null,"bio": string,"comfort_level": Database["public"]['Enums']["practice_comfort"],"created_at": string,"display_name": string,"home_area": string,"id": string,"learning_languages": (string)[],"learning_level": Database["public"]['Enums']["language_level"],"locale": string,"onboarding_completed_at": string | null,"role": Database["public"]['Enums']["profile_role"],"spoken_languages": (string)[],"suspended_until": string | null,"suspension_reason": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "adult_confirmed_at"?: string | null,"avatar_path"?: string | null,"bio"?: string,"comfort_level"?: Database["public"]['Enums']["practice_comfort"],"created_at"?: string,"display_name"?: string,"home_area"?: string,"id": string,"learning_languages"?: (string)[],"learning_level"?: Database["public"]['Enums']["language_level"],"locale"?: string,"onboarding_completed_at"?: string | null,"role"?: Database["public"]['Enums']["profile_role"],"spoken_languages"?: (string)[],"suspended_until"?: string | null,"suspension_reason"?: string,"updated_at"?: string
                  }
                  Update: {
                    "adult_confirmed_at"?: string | null,"avatar_path"?: string | null,"bio"?: string,"comfort_level"?: Database["public"]['Enums']["practice_comfort"],"created_at"?: string,"display_name"?: string,"home_area"?: string,"id"?: string,"learning_languages"?: (string)[],"learning_level"?: Database["public"]['Enums']["language_level"],"locale"?: string,"onboarding_completed_at"?: string | null,"role"?: Database["public"]['Enums']["profile_role"],"spoken_languages"?: (string)[],"suspended_until"?: string | null,"suspension_reason"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    
                  ]
                },"reports": {
                  Row: {
                    "admin_notes": string,"created_at": string,"details": string,"event_id": string | null,"evidence": NonNullable<Json>,"id": string,"message_id": string | null,"reason": Database["public"]['Enums']["report_reason"],"reported_user_id": string | null,"reporter_id": string,"reviewed_at": string | null,"reviewed_by": string | null,"status": Database["public"]['Enums']["report_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "admin_notes"?: string,"created_at"?: string,"details"?: string,"event_id"?: string | null,"evidence"?: NonNullable<Json>,"id"?: string,"message_id"?: string | null,"reason": Database["public"]['Enums']["report_reason"],"reported_user_id"?: string | null,"reporter_id": string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"]
                  }
                  Update: {
                    "admin_notes"?: string,"created_at"?: string,"details"?: string,"event_id"?: string | null,"evidence"?: NonNullable<Json>,"id"?: string,"message_id"?: string | null,"reason"?: Database["public"]['Enums']["report_reason"],"reported_user_id"?: string | null,"reporter_id"?: string,"reviewed_at"?: string | null,"reviewed_by"?: string | null,"status"?: Database["public"]['Enums']["report_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_event_id_fkey"
      columns: ["event_id"]
isOneToOne: false
      referencedRelation: "events"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_message_id_fkey"
      columns: ["message_id"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reported_user_id_fkey"
      columns: ["reported_user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reviewed_by_fkey"
      columns: ["reviewed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_roles": {
                  Row: {
                    "created_at": string,"granted_by": string | null,"role": Database["public"]['Enums']["staff_role"],"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"granted_by"?: string | null,"role": Database["public"]['Enums']["staff_role"],"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"granted_by"?: string | null,"role"?: Database["public"]['Enums']["staff_role"],"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_roles_granted_by_fkey"
      columns: ["granted_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "staff_roles_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"venues": {
                  Row: {
                    "accessibility_notes_en": string,"accessibility_notes_es": string,"address": string,"area": string,"created_at": string,"created_by": string | null,"entry_notes_en": string,"entry_notes_es": string,"id": string,"lat": number | null,"lng": number | null,"name": string,"parking_notes_en": string,"parking_notes_es": string,"updated_at": string,"kind": Database["public"]['Enums']["venue_kind"],"published": boolean,"sponsored": boolean,"perk_es": string,"perk_en": string,"terms_es": string,"terms_en": string,"sponsor_approved_at": string | null,"sponsor_approved_by": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "accessibility_notes_en"?: string,"accessibility_notes_es"?: string,"address"?: string,"area"?: string,"created_at"?: string,"created_by"?: string | null,"entry_notes_en"?: string,"entry_notes_es"?: string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"name": string,"parking_notes_en"?: string,"parking_notes_es"?: string,"updated_at"?: string,"kind"?: Database["public"]['Enums']["venue_kind"],"published"?: boolean,"sponsored"?: boolean,"perk_es"?: string,"perk_en"?: string,"terms_es"?: string,"terms_en"?: string,"sponsor_approved_at"?: string | null,"sponsor_approved_by"?: string | null
                  }
                  Update: {
                    "accessibility_notes_en"?: string,"accessibility_notes_es"?: string,"address"?: string,"area"?: string,"created_at"?: string,"created_by"?: string | null,"entry_notes_en"?: string,"entry_notes_es"?: string,"id"?: string,"lat"?: number | null,"lng"?: number | null,"name"?: string,"parking_notes_en"?: string,"parking_notes_es"?: string,"updated_at"?: string,"kind"?: Database["public"]['Enums']["venue_kind"],"published"?: boolean,"sponsored"?: boolean,"perk_es"?: string,"perk_en"?: string,"terms_es"?: string,"terms_en"?: string,"sponsor_approved_at"?: string | null,"sponsor_approved_by"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "venues_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"venue_claims": {
                  Row: {
                    "claimed_at": string,"code": string,"id": string,"redeemed_at": string | null,"redeemed_by": string | null,"user_id": string,"venue_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "claimed_at"?: string,"code": string,"id"?: string,"redeemed_at"?: string | null,"redeemed_by"?: string | null,"user_id": string,"venue_id": string
                  }
                  Update: {
                    "claimed_at"?: string,"code"?: string,"id"?: string,"redeemed_at"?: string | null,"redeemed_by"?: string | null,"user_id"?: string,"venue_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "venue_claims_redeemed_by_fkey"
      columns: ["redeemed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venue_claims_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venue_claims_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            "venue_offer_claims": {
              Row: {
                "claimed_at": string | null,"code": string | null,"id": string | null,"member_name": string | null,"redeemed_at": string | null,"redeemed_by": string | null,"user_id": string | null,"venue_id": string | null,"venue_name": string | null
              }
              Relationships: [
                {
      foreignKeyName: "venue_claims_redeemed_by_fkey"
      columns: ["redeemed_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venue_claims_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "venue_claims_venue_id_fkey"
      columns: ["venue_id"]
isOneToOne: false
      referencedRelation: "venues"
      referencedColumns: ["id"]
    }
              ]
            }
          }
          Functions: {
            "accept_chat_request":
{ Args: { "target_request_id": string }; Returns: string
                           },
"claim_venue_perk":
{ Args: { "target_venue": string }; Returns: { "code": string,"redeemed_at": string | null }[]
                           },
"redeem_venue_perk":
{ Args: { "target_code": string }; Returns: { "member_name": string,"redeemed_at": string,"venue_name": string }[]
                           },
"delete_event":
{ Args: { "target_event_id": string }; Returns: undefined
                           },
"set_event_venue":
{ Args: { "target_event_id": string,"target_venue_id": string | null }; Returns: undefined
                           },
"announce_to_event":
{ Args: { "body_en": string,"body_es": string,"target_event_id": string,"title_en": string,"title_es": string }; Returns: number
                           },
"assert_can_rsvp":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"assign_event_staff":
{ Args: { "target_event_id": string,"target_role": string,"target_user_id": string }; Returns: undefined
                           },
"block_user":
{ Args: { "target_user_id": string }; Returns: undefined
                           },
"can_manage_event":
{ Args: { "target_event_id": string }; Returns: boolean
                           },
"can_moderate":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"can_report_message":
{ Args: { "target_message_id": string,"target_user_id": string }; Returns: boolean
                           },
"can_send_message":
{ Args: { "target_conversation_id": string }; Returns: boolean
                           },
"can_view_event_roster":
{ Args: { "target_event_id": string }; Returns: boolean
                           },
"can_view_profile":
{ Args: { "target_user_id": string }; Returns: boolean
                           },
"cancel_chat_request":
{ Args: { "target_request_id": string }; Returns: undefined
                           },
"cancel_event":
{ Args: { "reason_en"?: string,"reason_es"?: string,"target_event_id": string }; Returns: undefined
                           },
"cancel_event_rsvp":
{ Args: { "target_event_id": string }; Returns: undefined
                           },
"check_in_attendee":
{ Args: { "target_event_id": string,"target_method"?: Database["public"]['Enums']["attendance_method"],"target_user_id": string }; Returns: undefined
                           },
"check_in_self":
{ Args: { "target_event_id": string }; Returns: undefined
                           },
"claim_event_seat":
{ Args: { "target_event_id": string }; Returns: string
                           },
"confirm_event_seat":
{ Args: { "target_event_id": string }; Returns: undefined
                           },
"create_chat_request":
{ Args: { "target_recipient_id": string }; Returns: string
                           },
"create_event_occurrence":
{ Args: { "new_capacity"?: number,"new_venue_id"?: string,"target_date": string,"target_series_id": string }; Returns: string
                           },
"dearmor":
{ Args: { "": string }; Returns: string
                           },
"decline_chat_request":
{ Args: { "target_request_id": string }; Returns: undefined
                           },
"enqueue_notification":
{ Args: { "extra"?: Json,"target_event_id": string,"target_kind": Database["public"]['Enums']["notification_kind"],"target_user_id": string }; Returns: undefined
                           },
"event_met_attendees":
{ Args: { "target_event_id": string }; Returns: {
              "bio": string,"display_name": string,"learning_languages": (string)[],"learning_level": Database["public"]['Enums']["language_level"],"spoken_languages": (string)[],"user_id": string
            }[]
                           },
"event_roster":
{ Args: { "target_event_id": string }; Returns: {
              "check_in_method": Database["public"]['Enums']["attendance_method"],"checked_in_at": string,"comfort_level": Database["public"]['Enums']["practice_comfort"],"display_name": string,"learning_languages": (string)[],"learning_level": Database["public"]['Enums']["language_level"],"queue_position": number,"spoken_languages": (string)[],"status": string,"user_id": string
            }[]
                           },
"gen_random_uuid":
{ Args: Record<PropertyKey, never>; Returns: string
                           },
"gen_salt":
{ Args: { "": string }; Returns: string
                           },
"grant_staff_role":
{ Args: { "target_role": Database["public"]['Enums']["staff_role"],"target_user_id": string }; Returns: undefined
                           },
"has_blocked_terms":
{ Args: { "input": string }; Returns: boolean
                           },
"has_staff_role":
{ Args: { "check_role": Database["public"]['Enums']["staff_role"] }; Returns: boolean
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_conversation_member":
{ Args: { "check_conversation_id": string,"check_user_id"?: string }; Returns: boolean
                           },
"is_conversation_participant":
{ Args: { "target_conversation_id": string }; Returns: boolean
                           },
"is_onboarded":
{ Args: { "user_id": string }; Returns: boolean
                           },
"is_owner":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_staff":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_suspended":
{ Args: { "target_user_id"?: string }; Returns: boolean
                           },
"join_event":
{ Args: { "target_event_id": string }; Returns: undefined
                           },
"leave_event_waitlist":
{ Args: { "target_event_id": string }; Returns: undefined
                           },
"log_audit":
{ Args: { "action": string,"detail"?: Json,"target_id": string,"target_kind": string }; Returns: undefined
                           },
"pgp_armor_headers":
{ Args: { "": string }; Returns: Record<string, unknown>[]
                           },
"pilot_metrics":
{ Args: { "target_from"?: string,"target_to"?: string }; Returns: { "checked_in": number,"converted": number,"events": number,"format": Database["public"]['Enums']["event_format"],"introductions": number,"language": string,"repeat_members": number,"rsvps": number,"unique_members": number }[]
                           },
"profiles_are_blocked":
{ Args: { "other_user_id": string }; Returns: boolean
                           },
"promote_waitlist":
{ Args: { "target_event_id": string }; Returns: string
                           },
"publish_event":
{ Args: { "target_event_id": string,"target_published": boolean }; Returns: undefined
                           },
"remove_event_staff":
{ Args: { "target_event_id": string,"target_role": string,"target_user_id": string }; Returns: undefined
                           },
"reschedule_event":
{ Args: { "new_ends_at": string,"new_starts_at": string,"target_event_id": string }; Returns: undefined
                           },
"resolve_report":
{ Args: { "new_status": Database["public"]['Enums']["report_status"],"notes"?: string,"target_report_id": string }; Returns: undefined
                           },
"revoke_staff_role":
{ Args: { "target_role": Database["public"]['Enums']["staff_role"],"target_user_id": string }; Returns: undefined
                           },
"set_event_capacity":
{ Args: { "target_capacity": number,"target_event_id": string }; Returns: number
                           },
"set_event_optin":
{ Args: { "target_discoverable": boolean,"target_event_id": string }; Returns: undefined
                           },
"set_member_suspension":
{ Args: { "reason"?: string,"target_user_id": string,"until": string | null }; Returns: undefined
                           },
"slugify":
{ Args: { "input": string }; Returns: string
                           },
"staff_outbox":
{ Args: { "target_event_id"?: string }; Returns: { "created_at": string,"event_id": string,"event_title_en": string,"event_title_es": string,"failed": number,"id": string,"kind": Database["public"]['Enums']["notification_kind"],"payload": Json,"pending": number,"recipient_name": string,"recipients": number }[]
                           },
"start_direct_conversation":
{ Args: { "other_user_id": string }; Returns: string
                           },
"unblock_user":
{ Args: { "target_user_id": string }; Returns: undefined
                           },
"undo_check_in":
{ Args: { "target_event_id": string,"target_user_id": string }; Returns: undefined
                           },
"expire_waitlist_holds":
{ Args: never; Returns: number
                           },
"waitlist_hold_deadline":
{ Args: { "target_starts_at": string }; Returns: string
                           },
"waitlist_hold_window":
{ Args: never; Returns: unknown
                           },
"waitlist_position":
{ Args: { "target_event_id": string }; Returns: number
                           }
          }
          Enums: {
            "attendance_method": "host"|"self"|"walk_in","chat_request_status": "pending"|"accepted"|"declined"|"cancelled","event_format": "language_exchange"|"cowork"|"networking"|"social"|"outdoor"|"workshop"|"other","event_level": "all_levels"|"beginner"|"intermediate"|"advanced","event_visibility": "public"|"unlisted"|"invite_only","language_level": "beginner"|"intermediate"|"advanced","notification_kind": "rsvp_confirmed"|"waitlist_joined"|"waitlist_promoted"|"waitlist_expired"|"event_reminder"|"event_updated"|"event_cancelled"|"introduction"|"event_announcement","notification_state": "pending"|"sent"|"failed"|"skipped","practice_comfort": "first_time"|"some_experience"|"confident","profile_role": "member"|"admin","report_reason": "harassment"|"spam"|"hate"|"sexual_content"|"impersonation"|"other","report_status": "open"|"reviewing"|"resolved"|"dismissed","staff_role": "owner"|"organizer"|"host"|"moderator","venue_kind": "cowork"|"network"|"social"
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
            "attendance_method": ["host", "self", "walk_in"],"chat_request_status": ["pending", "accepted", "declined", "cancelled"],"event_format": ["language_exchange", "cowork", "networking", "social", "outdoor", "workshop", "other"],"event_level": ["all_levels", "beginner", "intermediate", "advanced"],"event_visibility": ["public", "unlisted", "invite_only"],"language_level": ["beginner", "intermediate", "advanced"],"notification_kind": ["rsvp_confirmed", "waitlist_joined", "waitlist_promoted", "waitlist_expired", "event_reminder", "event_updated", "event_cancelled", "introduction", "event_announcement"],"notification_state": ["pending", "sent", "failed", "skipped"],"practice_comfort": ["first_time", "some_experience", "confident"],"profile_role": ["member", "admin"],"report_reason": ["harassment", "spam", "hate", "sexual_content", "impersonation", "other"],"report_status": ["open", "reviewing", "resolved", "dismissed"],"staff_role": ["owner", "organizer", "host", "moderator"]
          }
        }
} as const
