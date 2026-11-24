-- NómadaLingo 2.0 — staff communications
--
-- The last dashboard area: the team can see what has been sent to members and
-- announce something to an event's attendees. Both halves are enforced here:
--
--   * notification_outbox is per-recipient and RLS only lets a member read
--     their own rows, so staff read it through `staff_outbox()`, which filters
--     every row by `can_manage_event()` — a moderator sees the reports queue,
--     not other events' mail;
--   * `announce_to_event()` fans out one outbox row per recipient in the
--     recipient's own interface language, stamps the batch with a shared
--     `broadcast_id`, and writes the audit row. The caller cannot pick
--     recipients: the audience is exactly the event's reservations and
--     waitlist, the same list event_updated and event_cancelled use.
--
-- Multi-recipient notifications (updates, cancellations, announcements) share
-- a broadcast_id so the dashboard can show one line per message instead of one
-- line per member.

alter type public.notification_kind add value if not exists 'event_announcement';

-- Groups the rows of one fan-out. Individual notifications (a promotion, an
-- introduction) leave it null and are reported one row each.
alter table public.notification_outbox
  add column if not exists broadcast_id uuid;

create index if not exists notification_outbox_broadcast_idx
  on public.notification_outbox (broadcast_id)
  where broadcast_id is not null;

-- ---------------------------------------------------------------------------
-- Announce
-- ---------------------------------------------------------------------------

create or replace function public.announce_to_event(
  target_event_id uuid,
  title_es text,
  title_en text,
  body_es text,
  body_en text
)
returns integer
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  broadcast uuid;
  recipients integer := 0;
begin
  if not public.can_manage_event(target_event_id) then
    raise exception 'not_event_staff' using errcode = '42501';
  end if;

  if coalesce(nullif(trim(title_es), ''), nullif(trim(title_en), '')) is null
     or coalesce(nullif(trim(body_es), ''), nullif(trim(body_en), '')) is null then
    raise exception 'announcement_empty' using errcode = '22023';
  end if;

  if char_length(title_es) > 120 or char_length(title_en) > 120
     or char_length(body_es) > 1000 or char_length(body_en) > 1000 then
    raise exception 'announcement_too_long' using errcode = '22023';
  end if;

  if not exists (select 1 from public.events where id = target_event_id) then
    raise exception 'event_not_found' using errcode = '22023';
  end if;

  -- A field left blank falls back to the other language, so a recipient never
  -- opens an announcement with a missing half.
  title_es := coalesce(nullif(trim(title_es), ''), nullif(trim(title_en), ''), '');
  title_en := coalesce(nullif(trim(title_en), ''), nullif(trim(title_es), ''), '');
  body_es := coalesce(nullif(trim(body_es), ''), nullif(trim(body_en), ''), '');
  body_en := coalesce(nullif(trim(body_en), ''), nullif(trim(body_es), ''), '');

  broadcast := gen_random_uuid();

  with audience as (
    select user_id from public.event_rsvps where event_id = target_event_id
    union
    select user_id from public.event_waitlist where event_id = target_event_id
  )
  insert into public.notification_outbox
    (kind, event_id, user_id, locale, payload, broadcast_id)
  select 'event_announcement', target_event_id, audience.user_id,
         coalesce(p.locale, 'es'),
         jsonb_build_object(
           'title_es', title_es, 'title_en', title_en,
           'body_es', body_es, 'body_en', body_en
         ),
         broadcast
    from audience
    join public.profiles p on p.id = audience.user_id;

  get diagnostics recipients = row_count;

  if recipients > 0 then
    perform public.log_audit('event.announced', 'event', target_event_id,
      jsonb_build_object('recipients', recipients, 'broadcast_id', broadcast));
  end if;

  return recipients;
end;
$$;

-- ---------------------------------------------------------------------------
-- Read the outbox as staff
-- ---------------------------------------------------------------------------

create or replace function public.staff_outbox(target_event_id uuid default null)
returns table (
  id uuid,
  kind public.notification_kind,
  event_id uuid,
  event_title_es text,
  event_title_en text,
  recipient_name text,
  recipients integer,
  pending integer,
  failed integer,
  created_at timestamptz,
  payload jsonb
)
language plpgsql
stable
security definer
set search_path = public, pg_catalog
as $$
begin
  if not public.is_staff() then
    raise exception 'not_staff' using errcode = '42501';
  end if;

  return query
  select * from (
    with visible as (
      select o.id, o.kind, o.event_id, o.user_id, o.locale, o.payload,
             o.state, o.broadcast_id, o.created_at,
             e.title_es as ev_title_es, e.title_en as ev_title_en,
             p.display_name as member_name
        from public.notification_outbox o
        join public.events e on e.id = o.event_id
        left join public.profiles p on p.id = o.user_id
       where (target_event_id is null or o.event_id = target_event_id)
         and public.can_manage_event(o.event_id)
    )
    -- One fan-out, one line: the dashboard reads delivery state per message.
    -- Every row of a batch carries the same payload, so any one of them is the
    -- message text.
    select v.broadcast_id as id,
           v.kind,
           v.event_id,
           min(v.ev_title_es) as event_title_es,
           min(v.ev_title_en) as event_title_en,
           null::text as recipient_name,
           count(*)::integer as recipients,
           count(*) filter (where v.state = 'pending')::integer as pending,
           count(*) filter (where v.state = 'failed')::integer as failed,
           min(v.created_at) as created_at,
           (array_agg(v.payload))[1] as payload
      from visible v
     where v.broadcast_id is not null
     group by v.broadcast_id, v.kind, v.event_id
    union all
    -- Individual notifications keep their own row and the recipient's name.
    select v.id,
           v.kind,
           v.event_id,
           v.ev_title_es as event_title_es,
           v.ev_title_en as event_title_en,
           v.member_name as recipient_name,
           1 as recipients,
           (v.state = 'pending')::integer as pending,
           (v.state = 'failed')::integer as failed,
           v.created_at,
           v.payload
      from visible v
     where v.broadcast_id is null
  ) as combined
   order by combined.created_at desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke execute on function public.announce_to_event(uuid, text, text, text, text) from public, anon;
revoke execute on function public.staff_outbox(uuid) from public, anon;

grant execute on function public.announce_to_event(uuid, text, text, text, text) to authenticated;
grant execute on function public.staff_outbox(uuid) to authenticated;
