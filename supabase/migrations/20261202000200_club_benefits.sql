begin;
create function public.reserve_club_exchange(target_event_id uuid)
returns uuid language plpgsql security definer set search_path=public,pg_catalog as $$
declare e public.events; p public.club_paid_periods; used uuid;
begin
  perform public.assert_can_rsvp();
  select * into e from public.events where id=target_event_id for update;
  perform public.assert_booking_window(e.id);
  if e.id is null or not e.published or e.cancelled_at is not null or e.starts_at <= now()
    or e.format <> 'language_exchange' or not exists(select 1 from public.club_event_rules
      where event_id=e.id and included and approved_at is not null) then raise exception 'exchange_not_included'; end if;
  select * into p from public.club_paid_periods where id=public.club_current_period(auth.uid()) for update;
  if p.id is null then raise exception 'active_membership_required'; end if;
  if e.starts_at < p.starts_at or e.starts_at >= p.ends_at then raise exception 'outside_paid_period'; end if;
  select id into used from public.club_session_uses where period_id=p.id and released_at is null and event_id=e.id;
  if used is not null then return used; end if;
  if exists(select 1 from public.club_session_uses where period_id=p.id and released_at is null) then raise exception 'allowance_used'; end if;
  if exists(select 1 from public.event_rsvps where event_id=e.id and user_id=auth.uid()) then raise exception 'already_reserved'; end if;
  if (select count(*) from public.event_rsvps where event_id=e.id) >= e.capacity then raise exception 'event_full'; end if;
  insert into public.club_session_uses(period_id,event_id,user_id) values(p.id,e.id,auth.uid()) returning id into used;
  insert into public.event_rsvps(event_id,user_id,club_session_use_id) values(e.id,auth.uid(),used);
  delete from public.event_waitlist where event_id=e.id and user_id=auth.uid();
  perform public.enqueue_notification('rsvp_confirmed',e.id,auth.uid());
  return used;
end $$;

create function public.claim_club_perk(target_offer uuid)
returns public.club_perk_claims language plpgsql security definer set search_path=public,pg_catalog as $$
declare p uuid; offer public.club_partner_offers; claim public.club_perk_claims;
begin
  perform public.assert_can_rsvp();
  p:=public.club_current_period(auth.uid());
  if p is null then raise exception 'active_membership_required'; end if;
  select * into offer from public.club_partner_offers where id=target_offer and published
    and valid_from <= now() and valid_until > now() for share;
  if offer.id is null then raise exception 'offer_unavailable'; end if;
  -- One idempotent claim per offer per paid period; no repeat taps issue codes.
  insert into public.club_perk_claims(offer_id,period_id,user_id) values(offer.id,p,auth.uid()) on conflict do nothing;
  select * into claim from public.club_perk_claims where offer_id=offer.id and period_id=p and user_id=auth.uid();
  return claim;
end $$;

create function public.redeem_club_perk(target_code text)
returns public.club_perk_claims language plpgsql security definer set search_path=public,pg_catalog as $$
declare claim public.club_perk_claims;
begin
  if not public.is_staff() then raise exception 'not_staff' using errcode='42501'; end if;
  select * into claim from public.club_perk_claims where code=upper(trim(target_code)) for update;
  if claim.id is null or claim.redeemed_at is not null then raise exception 'code_unavailable'; end if;
  if not exists(select 1 from public.club_paid_periods where id=claim.period_id and reversed_at is null
    and starts_at <= now() and ends_at > now()) then raise exception 'membership_period_expired'; end if;
  if not exists(select 1 from public.club_partner_offers where id=claim.offer_id and published
    and valid_from <= now() and valid_until > now()) then raise exception 'offer_unavailable'; end if;
  update public.club_perk_claims set redeemed_at=now(),redeemed_by=auth.uid() where id=claim.id returning * into claim;
  perform public.log_audit('club.perk_redeemed','profile',claim.user_id,jsonb_build_object('claim_id',claim.id));
  return claim;
end $$;

-- Expose only customer-facing terms, never the approval contact/document.
create function public.club_available_offers()
returns table(id uuid,venue_id uuid,benefit_es text,benefit_en text,requirements_es text,requirements_en text,
  location text,valid_from timestamptz,valid_until timestamptz)
language sql stable security definer set search_path=public,pg_catalog as $$
  select o.id,o.venue_id,o.benefit_es,o.benefit_en,o.requirements_es,o.requirements_en,o.location,o.valid_from,o.valid_until
  from public.club_partner_offers o join public.venues v on v.id=o.venue_id
  where o.published and v.published and o.valid_from <= now() and o.valid_until > now()
$$;

create function public.begin_club_membership(target_plan text)
returns public.club_memberships language plpgsql security definer set search_path=public,pg_catalog as $$
declare m public.club_memberships; plan public.club_plans;
begin
  perform public.assert_can_rsvp();
  perform 1 from public.profiles where id=auth.uid() for update;
  select * into plan from public.club_plans where id=target_plan and approved_at is not null;
  if plan.id is null then raise exception 'plan_not_available'; end if;
  select * into m from public.club_memberships where user_id=auth.uid() and status not in ('CANCELLED','EXPIRED');
  if m.id is not null then return m; end if;
  if public.club_current_period(auth.uid()) is not null then raise exception 'paid_period_still_active'; end if;
  insert into public.club_memberships(user_id,plan_id,environment) values(auth.uid(),plan.id,plan.environment) returning * into m;
  return m;
end $$;

create function public.request_ticket_refund(checkout uuid,reason text)
returns public.payment_refunds language plpgsql security definer set search_path=public,pg_catalog as $$
declare c public.payment_checkouts; e public.events; refund public.payment_refunds;
begin
  select * into c from public.payment_checkouts where id=checkout;
  select * into e from public.events where id=c.event_id for update;
  select * into c from public.payment_checkouts where id=checkout for update;
  if auth.uid() is null or (c.user_id is distinct from auth.uid() and not public.is_owner()) then raise exception 'not_authorized'; end if;
  select * into refund from public.payment_refunds where checkout_id=c.id and state in ('requested','pending','review_required');
  if refund.id is not null then return refund; end if;
  if c.state <> 'confirmed' then raise exception 'confirmed_payment_required'; end if;
  if not public.is_owner() and e.cancelled_at is null and e.starts_at < now()+make_interval(hours=>c.refund_cutoff_hours) then
    raise exception 'refund_cutoff_passed';
  end if;
  insert into public.payment_refunds(checkout_id,requested_by,reason,amount_minor)
    values(c.id,auth.uid(),left(reason,500),c.amount_minor-c.refunded_minor) returning * into refund;
  update public.payment_checkouts set state='refund_pending',updated_at=now() where id=c.id;
  -- Release inventory independently of PayPal refund settlement. Ticket is no
  -- longer valid; a retry cannot check it in or issue another refund.
  delete from public.event_rsvps where payment_checkout_id=c.id;
  perform public.promote_waitlist(c.event_id);
  perform public.log_audit('payment.refund_requested','event',c.event_id,jsonb_build_object('refund_id',refund.id));
  return refund;
end $$;

revoke all on function public.reserve_club_exchange(uuid),public.claim_club_perk(uuid),public.redeem_club_perk(text),
  public.begin_club_membership(text),public.request_ticket_refund(uuid,text),public.club_available_offers() from public,anon;
grant execute on function public.reserve_club_exchange(uuid),public.claim_club_perk(uuid),public.redeem_club_perk(text),
  public.begin_club_membership(text),public.request_ticket_refund(uuid,text),public.club_available_offers() to authenticated;
commit;
