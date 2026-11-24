import type { Enums, Json, Tables } from '@/lib/database.types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/backend';
import { throwIfError } from '@/lib/data/mvp';

/**
 * Staff-side reads and writes.
 *
 * Every rule lives on the server: this module only calls it. Nothing here
 * filters by role, because a filter the client applies is a filter the client
 * can remove — `is_staff()`, `can_manage_event()`, `can_moderate()` and the row
 * level security policies are what actually decide.
 */

export type StaffEvent = Tables<'events'> & {
  venue: Tables<'venues'> | null;
  series: Tables<'event_series'> | null;
};
export type StaffSeries = Tables<'event_series'>;
export type StaffVenue = Tables<'venues'>;

/**
 * One line in the communications area: a fan-out grouped by its broadcast, or a
 * single notification with the recipient's name. Delivery counts come from the
 * outbox rows themselves, so the screen cannot claim a message was sent.
 */
export type StaffOutboxRow = {
  id: string;
  kind: Enums<'notification_kind'>;
  event_id: string | null;
  event_title_es: string | null;
  event_title_en: string | null;
  recipient_name: string | null;
  recipients: number;
  pending: number;
  failed: number;
  created_at: string;
  payload: Json;
};

export type StaffAccess = {
  isStaff: boolean;
  isOwner: boolean;
  canModerate: boolean;
};

export type RosterRow = {
  user_id: string;
  display_name: string;
  status: string;
  queue_position: number | null;
  checked_in_at: string | null;
  check_in_method: Enums<'attendance_method'> | null;
  spoken_languages: string[];
  learning_languages: string[];
  learning_level: Enums<'language_level'>;
  comfort_level: Enums<'practice_comfort'>;
};

export type StaffReport = Tables<'reports'> & {
  reporter_name: string;
  reported_name: string | null;
};

export type StaffRole = {
  user_id: string;
  role: Enums<'staff_role'>;
  display_name: string;
};

export type PilotMetric = {
  format: Enums<'event_format'>;
  language: string;
  events: number;
  rsvps: number;
  checked_in: number;
  unique_members: number;
  converted: number;
  repeat_members: number;
  introductions: number;
};

const EVENT_SELECT = '*, venue:venues(*), series:event_series(*)';

export function useStaffAccess() {
  return useQuery({
    queryKey: ['staff-access'],
    queryFn: async (): Promise<StaffAccess> => {
      const [staff, owner, moderator] = await Promise.all([
        supabase.rpc('is_staff'),
        supabase.rpc('is_owner'),
        supabase.rpc('can_moderate'),
      ]);
      throwIfError(staff.error);
      throwIfError(owner.error);
      throwIfError(moderator.error);
      return {
        isStaff: staff.data === true,
        isOwner: owner.data === true,
        canModerate: moderator.data === true,
      };
    },
  });
}

/** Every occurrence staff can see: drafts, cancelled and published alike. */
export function useStaffCalendar() {
  return useQuery({
    queryKey: ['staff-calendar'],
    queryFn: async (): Promise<StaffEvent[]> => {
      const { data, error } = await supabase
        .from('events')
        .select(EVENT_SELECT)
        .order('starts_at')
        .limit(300);
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useStaffEvent(eventId?: string) {
  return useQuery({
    queryKey: ['staff-event', eventId],
    enabled: Boolean(eventId),
    queryFn: async (): Promise<StaffEvent | null> => {
      const { data, error } = await supabase
        .from('events')
        .select(EVENT_SELECT)
        .eq('id', eventId!)
        .maybeSingle();
      throwIfError(error);
      return data ?? null;
    },
  });
}

export function useStaffSeries() {
  return useQuery({
    queryKey: ['staff-series'],
    queryFn: async (): Promise<StaffSeries[]> => {
      const { data, error } = await supabase
        .from('event_series')
        .select('*')
        .order('title_en');
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useStaffVenues() {
  return useQuery({
    queryKey: ['staff-venues'],
    queryFn: async (): Promise<StaffVenue[]> => {
      const { data, error } = await supabase.from('venues').select('*').order('name');
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useEventRoster(eventId?: string) {
  return useQuery({
    queryKey: ['staff-roster', eventId],
    enabled: Boolean(eventId),
    queryFn: async (): Promise<RosterRow[]> => {
      const { data, error } = await supabase.rpc('event_roster', {
        target_event_id: eventId!,
      });
      throwIfError(error);
      return (data ?? []) as RosterRow[];
    },
  });
}

export function useStaffReports() {
  return useQuery({
    queryKey: ['staff-reports'],
    queryFn: async (): Promise<StaffReport[]> => {
      const { data, error } = await supabase
        .from('reports')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(100);
      throwIfError(error);
      const rows = data ?? [];
      if (rows.length === 0) return [];

      const ids = [
        ...new Set(
          rows.flatMap((row) => [row.reporter_id, row.reported_user_id]).filter(Boolean) as string[],
        ),
      ];
      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id, display_name')
        .in('id', ids);
      throwIfError(profileError);

      const names = new Map((profiles ?? []).map((row) => [row.id, row.display_name]));
      // A profile can exist with an empty display name — the account was made
      // before onboarding finished. Never render a blank row: an em dash tells
      // the moderator there is a person to look at.
      const nameOf = (id: string | null | undefined) =>
        (id ? names.get(id) ?? '' : '').trim() || '—';
      return rows.map((row) => ({
        ...row,
        reporter_name: nameOf(row.reporter_id),
        reported_name: row.reported_user_id ? nameOf(row.reported_user_id) : null,
      }));
    },
  });
}

export function useStaffRoles() {
  return useQuery({
    queryKey: ['staff-roles'],
    queryFn: async (): Promise<StaffRole[]> => {
      const { data, error } = await supabase
        .from('staff_roles')
        .select('user_id, role')
        .order('role');
      throwIfError(error);
      const rows = data ?? [];
      if (rows.length === 0) return [];

      const { data: profiles, error: profileError } = await supabase
        .from('profiles')
        .select('id, display_name')
        .in(
          'id',
          rows.map((row) => row.user_id),
        );
      throwIfError(profileError);
      const names = new Map((profiles ?? []).map((row) => [row.id, row.display_name]));

      return rows.map((row) => {
        const name = (names.get(row.user_id) ?? '').trim();
        return {
          user_id: row.user_id,
          role: row.role,
          // Keep the emptiness visible rather than inventing a name; the team
          // screen says "no name yet" and an owner can go fix the profile.
          display_name: name,
        };
      });
    },
  });
}

/**
 * What has gone out, through the RPC that re-checks the caller's reach per
 * event. An optional event id narrows it to one meetup.
 */
export function useStaffOutbox(eventId?: string, enabled = true) {
  return useQuery({
    queryKey: ['staff-outbox', eventId ?? 'all'],
    enabled,
    queryFn: async (): Promise<StaffOutboxRow[]> => {
      const { data, error } = await supabase.rpc(
        'staff_outbox',
        eventId ? { target_event_id: eventId } : {},
      );
      throwIfError(error);
      return (data ?? []) as StaffOutboxRow[];
    },
  });
}

export function usePilotMetrics(fromIso: string, toIso: string, enabled = true) {
  return useQuery({
    queryKey: ['pilot-metrics', fromIso, toIso],
    enabled,
    queryFn: async (): Promise<PilotMetric[]> => {
      const { data, error } = await supabase.rpc('pilot_metrics', {
        target_from: fromIso,
        target_to: toIso,
      });
      throwIfError(error);
      return (data ?? []) as PilotMetric[];
    },
  });
}

/** Name search for walk-ins and role grants. Any signed-in member is readable. */export function useMemberSearch(term: string) {
  const query = term.trim();
  return useQuery({
    queryKey: ['member-search', query],
    enabled: query.length >= 2,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, suspended_until')
        .ilike('display_name', `%${query}%`)
        .order('display_name')
        .limit(8);
      throwIfError(error);
      return data ?? [];
    },
  });
}

export type EventSummary = { confirmed: number; waitlisted: number; checkedIn: number };

/**
 * Waitlist depth and check-in counts come from `event_roster()`, which is itself
 * gated: a moderator can list reports but not a guest list. So a `null` entry
 * means "you are not running this one", not "nobody is coming" — the two must
 * never look the same on screen.
 */
export function useEventSummaries(eventIds: string[]) {
  const key = eventIds.slice().sort().join(',');
  return useQuery({
    queryKey: ['event-summaries', key],
    enabled: eventIds.length > 0,
    queryFn: async (): Promise<Map<string, EventSummary | null>> => {
      const entries = await Promise.all(
        eventIds.map(async (eventId) => {
          const { data, error } = await supabase.rpc('event_roster', {
            target_event_id: eventId,
          });
          if (error) return [eventId, null] as const;
          const rows = (data ?? []) as RosterRow[];
          return [
            eventId,
            {
              confirmed: rows.filter((row) => row.status === 'confirmed').length,
              waitlisted: rows.filter((row) => row.status === 'waitlisted').length,
              checkedIn: rows.filter((row) => row.checked_in_at).length,
            },
          ] as const;
        }),
      );
      return new Map(entries);
    },
  });
}

/** Members currently suspended, so a moderator can lift it without hunting. */
export function useSuspendedMembers() {
  return useQuery({
    queryKey: ['suspended-members'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('profiles')
        .select('id, display_name, suspended_until, suspension_reason')
        .gt('suspended_until', new Date().toISOString())
        .order('suspended_until');
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useStaffActions() {  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries();

  return {
    publish: useMutation({
      mutationFn: async (input: { eventId: string; published: boolean }) => {
        const { error } = await supabase.rpc('publish_event', {
          target_event_id: input.eventId,
          target_published: input.published,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    setCapacity: useMutation({
      mutationFn: async (input: { eventId: string; capacity: number }) => {
        const { data, error } = await supabase.rpc('set_event_capacity', {
          target_event_id: input.eventId,
          target_capacity: input.capacity,
        });
        throwIfError(error);
        return data ?? 0;
      },
      onSuccess: refresh,
    }),
    reschedule: useMutation({
      mutationFn: async (input: { eventId: string; startsAt: string; endsAt: string }) => {
        const { error } = await supabase.rpc('reschedule_event', {
          target_event_id: input.eventId,
          new_starts_at: input.startsAt,
          new_ends_at: input.endsAt,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    cancelEvent: useMutation({
      mutationFn: async (input: { eventId: string; reasonEs: string; reasonEn: string }) => {
        const { error } = await supabase.rpc('cancel_event', {
          target_event_id: input.eventId,
          reason_es: input.reasonEs,
          reason_en: input.reasonEn,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    createOccurrence: useMutation({
      mutationFn: async (input: { seriesId: string; date: string; capacity?: number }) => {
        const { data, error } = await supabase.rpc('create_event_occurrence', {
          target_series_id: input.seriesId,
          target_date: input.date,
          ...(input.capacity ? { new_capacity: input.capacity } : {}),
        });
        throwIfError(error);
        return data;
      },
      onSuccess: refresh,
    }),
    checkIn: useMutation({
      mutationFn: async (input: {
        eventId: string;
        userId: string;
        method: Enums<'attendance_method'>;
      }) => {
        const { error } = await supabase.rpc('check_in_attendee', {
          target_event_id: input.eventId,
          target_user_id: input.userId,
          target_method: input.method,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    undoCheckIn: useMutation({
      mutationFn: async (input: { eventId: string; userId: string }) => {
        const { error } = await supabase.rpc('undo_check_in', {
          target_event_id: input.eventId,
          target_user_id: input.userId,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    resolveReport: useMutation({
      mutationFn: async (input: {
        reportId: string;
        status: Enums<'report_status'>;
        notes: string;
      }) => {
        const { error } = await supabase.rpc('resolve_report', {
          target_report_id: input.reportId,
          new_status: input.status,
          notes: input.notes,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    suspendMember: useMutation({
      mutationFn: async (input: { userId: string; until: string | null; reason: string }) => {
        const { error } = await supabase.rpc('set_member_suspension', {
          target_user_id: input.userId,
          // `until` is nullable in SQL — null lifts the suspension — but the
          // generated types mark it required because it has no default value.
          until: input.until as string,
          reason: input.reason,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    announce: useMutation({
      mutationFn: async (input: {
        eventId: string;
        titleEs: string;
        titleEn: string;
        bodyEs: string;
        bodyEn: string;
      }) => {
        const { data, error } = await supabase.rpc('announce_to_event', {
          target_event_id: input.eventId,
          title_es: input.titleEs,
          title_en: input.titleEn,
          body_es: input.bodyEs,
          body_en: input.bodyEn,
        });
        throwIfError(error);
        // The server decides the audience; the count is what it actually wrote.
        return (data ?? 0) as number;
      },
      onSuccess: refresh,
    }),
    grantRole: useMutation({
      mutationFn: async (input: { userId: string; role: Enums<'staff_role'> }) => {
        const { error } = await supabase.rpc('grant_staff_role', {
          target_user_id: input.userId,
          target_role: input.role,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    revokeRole: useMutation({
      mutationFn: async (input: { userId: string; role: Enums<'staff_role'> }) => {
        const { error } = await supabase.rpc('revoke_staff_role', {
          target_user_id: input.userId,
          target_role: input.role,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
  };
}
