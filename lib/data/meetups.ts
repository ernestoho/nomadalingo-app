import type { Enums, Tables } from '@/lib/database.types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/backend';
import { throwIfError } from '@/lib/data/mvp';

export type Venue = Tables<'venues'>;
export type EventListing = Tables<'events'> & { venue: Venue | null };
export type EventSeries = Tables<'event_series'>;
export type EventFormat = Enums<'event_format'>;
export type EventLevel = Enums<'event_level'>;

/**
 * `held` is a seat a promotion gave you that you have not confirmed yet. It is
 * real — it counts against capacity — but it goes back to the queue if you do
 * not answer, which is why it is not the same as `confirmed`.
 */
export type SeatStatus = 'confirmed' | 'waitlisted' | 'held';

export type ExploreFilters = {
  from: string;
  to: string;
  area?: string;
  format?: EventFormat;
  level?: EventLevel;
  language?: 'es' | 'en';
};

const EVENT_SELECT = '*, venue:venues(*)';

export function useExploreEvents(filters: ExploreFilters) {
  return useQuery({
    queryKey: ['explore-events', filters],
    queryFn: async () => {
      let query = supabase
        .from('events')
        .select(EVENT_SELECT)
        .eq('published', true)
        .eq('visibility', 'public')
        .is('cancelled_at', null)
        // ends_at, not starts_at: a meetup already underway is still worth
        // showing — someone can walk over now — but one that has finished is not.
        .gte('ends_at', filters.from)
        .lte('starts_at', filters.to)
        .order('starts_at')
        .limit(100);

      if (filters.area) query = query.eq('area', filters.area);
      if (filters.format) query = query.eq('format', filters.format);
      if (filters.level) query = query.eq('level', filters.level);
      if (filters.language) query = query.contains('languages', [filters.language]);

      const { data, error } = await query;
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useEvent(eventId?: string) {
  return useQuery({
    queryKey: ['event', eventId],
    enabled: Boolean(eventId),
    queryFn: async () => {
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

/** The shareable page. Works without a session: RLS exposes published public events. */
export function useEventBySlug(slug?: string) {
  return useQuery({
    queryKey: ['event-slug', slug],
    enabled: Boolean(slug),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('events')
        .select(EVENT_SELECT)
        .eq('public_slug', slug!)
        .maybeSingle();
      throwIfError(error);
      return data ?? null;
    },
  });
}

export type EventSeatState = {
  status: SeatStatus | null;
  position: number | null;
  checkedIn: boolean;
  optIn: boolean | null;
  holdExpiresAt: string | null;
};

export function useEventSeatState(eventId?: string, userId?: string) {
  return useQuery({
    queryKey: ['event-seat', eventId, userId],
    enabled: Boolean(eventId && userId),
    queryFn: async (): Promise<EventSeatState> => {
      const [rsvp, waitlist, attendance, optin] = await Promise.all([
        supabase
          .from('event_rsvps')
          .select('event_id, hold_expires_at')
          .eq('event_id', eventId!)
          .eq('user_id', userId!)
          .maybeSingle(),
        supabase
          .from('event_waitlist')
          .select('event_id')
          .eq('event_id', eventId!)
          .eq('user_id', userId!)
          .maybeSingle(),
        supabase
          .from('event_attendance')
          .select('event_id')
          .eq('event_id', eventId!)
          .eq('user_id', userId!)
          .maybeSingle(),
        supabase
          .from('event_optins')
          .select('discoverable')
          .eq('event_id', eventId!)
          .eq('user_id', userId!)
          .maybeSingle(),
      ]);

      throwIfError(rsvp.error);
      throwIfError(waitlist.error);
      throwIfError(attendance.error);
      throwIfError(optin.error);

      let status: SeatStatus | null = null;
      let position: number | null = null;
      // Presence of a deadline, not the clock: the sweep is what ends a hold, so
      // the app must not declare a seat gone while a late confirmation would
      // still be accepted by the server.
      const holdExpiresAt = rsvp.data?.hold_expires_at ?? null;

      if (rsvp.data) status = holdExpiresAt ? 'held' : 'confirmed';
      else if (waitlist.data) {
        status = 'waitlisted';
        const { data, error } = await supabase.rpc('waitlist_position', {
          target_event_id: eventId!,
        });
        throwIfError(error);
        position = typeof data === 'number' ? data : null;
      }

      return {
        status,
        position,
        checkedIn: Boolean(attendance.data),
        optIn: optin.data ? optin.data.discoverable : null,
        holdExpiresAt,
      };
    },
  });
}

export type MyEvent = {
  event: EventListing;
  status: SeatStatus;
  position: number | null;
  checkedIn: boolean;
  holdExpiresAt: string | null;
};

export function useMyEvents(userId?: string) {
  return useQuery({
    queryKey: ['my-events', userId],
    enabled: Boolean(userId),
    queryFn: async (): Promise<MyEvent[]> => {
      const [rsvps, waitlist] = await Promise.all([
        supabase
          .from('event_rsvps')
          .select(`event_id, hold_expires_at, event:events(${EVENT_SELECT})`)
          .eq('user_id', userId!)
          .order('created_at', { ascending: false }),
        supabase
          .from('event_waitlist')
          .select(`event_id, event:events(${EVENT_SELECT})`)
          .eq('user_id', userId!)
          .order('created_at', { ascending: false }),
      ]);

      throwIfError(rsvps.error);
      throwIfError(waitlist.error);

      const attendance = await supabase
        .from('event_attendance')
        .select('event_id')
        .eq('user_id', userId!);
      throwIfError(attendance.error);
      const checkedInIds = new Set((attendance.data ?? []).map((row) => row.event_id));

      const confirmed: MyEvent[] = (rsvps.data ?? [])
        .filter((row) => row.event)
        .map((row) => ({
          event: row.event,
          status: row.hold_expires_at ? ('held' as const) : ('confirmed' as const),
          position: null,
          checkedIn: checkedInIds.has(row.event_id),
          holdExpiresAt: row.hold_expires_at ?? null,
        }));

      const queued: MyEvent[] = [];
      for (const row of waitlist.data ?? []) {
        if (!row.event) continue;
        const { data } = await supabase.rpc('waitlist_position', {
          target_event_id: row.event_id,
        });
        queued.push({
          event: row.event,
          status: 'waitlisted' as const,
          position: typeof data === 'number' ? data : null,
          checkedIn: false,
          holdExpiresAt: null,
        });
      }

      return [...confirmed, ...queued];
    },
  });
}

export type MetAttendee = {
  user_id: string;
  display_name: string;
  spoken_languages: string[];
  learning_languages: string[];
  learning_level: Enums<'language_level'>;
  bio: string;
};

export function useMetAttendees(eventId?: string, enabled = true) {
  return useQuery({
    queryKey: ['met-attendees', eventId],
    enabled: Boolean(eventId && enabled),
    queryFn: async (): Promise<MetAttendee[]> => {
      const { data, error } = await supabase.rpc('event_met_attendees', {
        target_event_id: eventId!,
      });
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useMeetupActions() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries();

  return {
    claimSeat: useMutation({
      mutationFn: async (eventId: string): Promise<SeatStatus> => {
        const { data, error } = await supabase.rpc('claim_event_seat', {
          target_event_id: eventId,
        });
        throwIfError(error);
        return data === 'waitlisted' ? 'waitlisted' : 'confirmed';
      },
      onSuccess: refresh,
    }),
    /** Answers a held seat. Idempotent on the server: nothing held, nothing changes. */
    confirmSeat: useMutation({
      mutationFn: async (eventId: string) => {
        const { error } = await supabase.rpc('confirm_event_seat', {
          target_event_id: eventId,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    leaveWaitlist: useMutation({
      mutationFn: async (eventId: string) => {
        const { error } = await supabase.rpc('leave_event_waitlist', {
          target_event_id: eventId,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    cancelRsvp: useMutation({
      mutationFn: async (eventId: string) => {
        const { error } = await supabase.rpc('cancel_event_rsvp', {
          target_event_id: eventId,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    setOptIn: useMutation({
      mutationFn: async (input: { eventId: string; discoverable: boolean }) => {
        const { error } = await supabase.rpc('set_event_optin', {
          target_event_id: input.eventId,
          target_discoverable: input.discoverable,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
    checkInSelf: useMutation({
      mutationFn: async (eventId: string) => {
        const { error } = await supabase.rpc('check_in_self', {
          target_event_id: eventId,
        });
        throwIfError(error);
      },
      onSuccess: refresh,
    }),
  };
}
