-- Payment infrastructure is inert until an owner approves an event price or
-- membership plan. No existing event, reservation or public perk is converted.
begin;

create table public.payment_event_terms (
  event_id uuid primary key references public.events(id) on delete restrict,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency = 'USD'),
  cancellation_es text not null check (length(trim(cancellation_es)) > 0),
  cancellation_en text not null check (length(trim(cancellation_en)) > 0),
  refund_cutoff_hours integer not null default 24 check (refund_cutoff_hours >= 0),
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null,
  environment text not null check (environment in ('sandbox','live')),
  created_at timestamptz not null default now()
);

create table public.payment_checkouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  event_id uuid not null references public.events(id) on delete restrict,
  environment text not null check (environment in ('sandbox','live')),
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency = 'USD'),
  terms_es text not null,
  terms_en text not null,
  refund_cutoff_hours integer not null,
  state text not null default 'creating' check (state in (
    'creating','approval_pending','capturing','payment_pending','confirmed',
    'cancelled','expired','refund_pending','refunded','review_required')),
  paypal_order_id text,
  paypal_capture_id text,
  approval_url text,
  hold_expires_at timestamptz not null default now() + interval '15 minutes',
  capture_started_at timestamptz,
  confirmed_at timestamptz,
  refunded_minor integer not null default 0 check (refunded_minor >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(environment,paypal_order_id),
  unique(environment,paypal_capture_id),
  check (refunded_minor <= amount_minor)
);
create unique index payment_one_open_checkout on public.payment_checkouts(user_id,event_id)
  where state not in ('cancelled','expired','refunded');

alter table public.event_rsvps add column payment_checkout_id uuid
  references public.payment_checkouts(id) on delete restrict;
alter table public.event_rsvps add column payment_invitation boolean not null default false;

create table public.payment_refunds (
  id uuid primary key default gen_random_uuid(),
  checkout_id uuid not null references public.payment_checkouts(id) on delete restrict,
  requested_by uuid references public.profiles(id) on delete set null,
  reason text not null,
  amount_minor integer not null check (amount_minor > 0),
  state text not null default 'requested' check (state in ('requested','pending','completed','failed','review_required')),
  paypal_refund_id text unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index payment_one_pending_refund on public.payment_refunds(checkout_id)
  where state in ('requested','pending','review_required');

create table public.club_plans (
  id text primary key,
  environment text not null check (environment in ('sandbox','live')),
  paypal_plan_id text not null,
  amount_minor integer not null default 3000 check (amount_minor = 3000),
  currency text not null default 'USD' check (currency = 'USD'),
  approved_at timestamptz,
  unique(environment,paypal_plan_id)
);
create table public.club_memberships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles(id) on delete set null,
  plan_id text not null references public.club_plans(id) on delete restrict,
  environment text not null check (environment in ('sandbox','live')),
  paypal_subscription_id text,
  approval_url text,
  status text not null default 'CREATING' check (status in
    ('CREATING','APPROVAL_PENDING','APPROVED','ACTIVE','SUSPENDED','CANCELLED','EXPIRED')),
  cancellation_requested_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(environment,paypal_subscription_id)
);
create unique index club_one_open_subscription on public.club_memberships(user_id)
  where status not in ('CANCELLED','EXPIRED');
-- Subscription status is not an entitlement. Only a verified transaction funds
-- a period. Preserve reversals and payment IDs even after account deletion.
create table public.club_paid_periods (
  id uuid primary key default gen_random_uuid(),
  membership_id uuid not null references public.club_memberships(id) on delete restrict,
  paypal_transaction_id text not null unique,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  amount_minor integer not null check (amount_minor > 0),
  currency text not null check (currency = 'USD'),
  reversed_at timestamptz,
  check (ends_at > starts_at)
);
create table public.club_event_rules (
  event_id uuid primary key references public.events(id) on delete restrict,
  included boolean not null default false,
  public_booking_opens_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id) on delete set null
);
create table public.club_session_uses (
  id uuid primary key default gen_random_uuid(),
  period_id uuid not null references public.club_paid_periods(id) on delete restrict,
  event_id uuid not null references public.events(id) on delete restrict,
  user_id uuid references public.profiles(id) on delete set null,
  reserved_at timestamptz not null default now(),
  released_at timestamptz
);
create unique index club_one_exchange_per_period on public.club_session_uses(period_id)
  where released_at is null;
alter table public.event_rsvps add column club_session_use_id uuid
  references public.club_session_uses(id) on delete restrict;

-- Written approval is private staff data, not marketing copy. Offers are
-- separately versioned so changing terms cannot change an existing claim.
create table public.club_partner_offers (
  id uuid primary key default gen_random_uuid(),
  venue_id uuid not null references public.venues(id) on delete restrict,
  approving_contact text not null default '',
  written_approval text not null default '',
  benefit_es text not null default '',
  benefit_en text not null default '',
  requirements_es text not null default '',
  requirements_en text not null default '',
  location text not null default '',
  valid_from timestamptz,
  valid_until timestamptz,
  limit_per_period integer not null default 1 check (limit_per_period > 0),
  published boolean not null default false,
  approved_by uuid references public.profiles(id) on delete set null,
  check (not published or (
    length(trim(approving_contact)) > 0 and length(trim(written_approval)) > 0
    and length(trim(benefit_es)) > 0 and length(trim(benefit_en)) > 0
    and length(trim(requirements_es)) > 0 and length(trim(requirements_en)) > 0
    and length(trim(location)) > 0 and valid_from is not null
    and valid_until > valid_from and approved_by is not null))
);
create table public.club_perk_claims (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.club_partner_offers(id) on delete restrict,
  period_id uuid not null references public.club_paid_periods(id) on delete restrict,
  user_id uuid references public.profiles(id) on delete set null,
  code text not null unique default upper(encode(gen_random_bytes(12),'hex')),
  redeemed_at timestamptz,
  redeemed_by uuid references public.profiles(id) on delete set null,
  unique(offer_id,period_id,user_id)
);

create table public.paypal_webhook_events (
  environment text not null check (environment in ('sandbox','live')),
  event_id text not null,
  event_type text not null,
  payload jsonb not null,
  state text not null default 'received' check (state in ('received','processed','retry','review_required')),
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  attempts integer not null default 0,
  primary key(environment,event_id)
);

do $$ declare t text; begin
  foreach t in array array['payment_event_terms','payment_checkouts','payment_refunds',
    'club_plans','club_memberships','club_paid_periods','club_event_rules',
    'club_session_uses','club_partner_offers','club_perk_claims','paypal_webhook_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
grant select on public.payment_event_terms, public.club_event_rules to anon, authenticated;
create policy payment_terms_read on public.payment_event_terms for select
  using (approved_at is not null and exists(select 1 from public.events e where e.id = event_id and e.published));
create policy club_rules_read on public.club_event_rules for select using (approved_at is not null);
grant select on public.payment_checkouts,public.club_memberships,public.club_paid_periods,
  public.club_session_uses,public.club_perk_claims to authenticated;
create policy checkout_read on public.payment_checkouts for select to authenticated
  using (user_id = (select auth.uid()) or public.can_view_event_roster(event_id));
create policy membership_read on public.club_memberships for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_owner()));
create policy period_read on public.club_paid_periods for select to authenticated using (
  exists(select 1 from public.club_memberships m where m.id = membership_id and m.user_id = auth.uid()));
create policy session_use_read on public.club_session_uses for select to authenticated using (user_id = (select auth.uid()));
create policy perk_claim_read on public.club_perk_claims for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_staff()));

commit;
