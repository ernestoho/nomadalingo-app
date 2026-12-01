import type { Enums, Tables } from '@/lib/database.types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/backend';
import { throwIfError } from '@/lib/data/mvp';
import type { EventListing } from '@/lib/data/meetups';

export type Venue = Tables<'venues'>;
export type VenueKind = Enums<'venue_kind'>;
export type VenueClaim = Tables<'venue_claims'>;

/**
 * The order is the reading order of the directory, not the database's: a member
 * looking for somewhere to work scans coworkers first, then rooms full of
 * people, then places to sit.
 */
export const VENUE_KINDS = ['cowork', 'network', 'social'] as const satisfies readonly VenueKind[];

export function venueKindLabel(kind: VenueKind, es: boolean) {
  if (kind === 'cowork') return es ? 'Coworking' : 'Coworking';
  if (kind === 'network') return es ? 'Networking' : 'Networking';
  return es ? 'Social' : 'Social';
}

/**
 * An offer is only shown when the club has actually agreed it. `published` is
 * enforced by RLS, and this is the second check in the component: a row that
 * reaches the client through staff access must not render a member-facing
 * claim button.
 */
export function hasLiveOffer(venue: Venue) {
  return venue.sponsored && venue.published;
}

export function venueAddress(venue: Venue) {
  return [venue.address, venue.area].filter((part) => Boolean(part && part.trim())).join(' · ');
}

export function useVenues(kind?: VenueKind) {
  return useQuery({
    queryKey: ['venues', kind ?? 'all'],
    queryFn: async () => {
      let request = supabase
        .from('venues')
        .select('*')
        .eq('published', true)
        // Sponsors first, because the club's partners keep the lights on, then
        // alphabetical so the list does not reshuffle between visits.
        .order('sponsored', { ascending: false })
        .order('name');

      if (kind) request = request.eq('kind', kind);
      const { data, error } = await request;
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useVenue(venueId?: string) {
  return useQuery({
    queryKey: ['venue', venueId],
    enabled: Boolean(venueId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('venues')
        .select('*')
        .eq('id', venueId!)
        .maybeSingle();
      throwIfError(error);
      return data;
    },
  });
}

/**
 * Meetups at one venue. Old events keep their free-text `location_name` and no
 * `venue_id`, so they simply do not appear here — they still appear on Explore,
 * where the free-text name is what renders.
 */
export function useVenueEvents(venueId?: string) {
  return useQuery({
    queryKey: ['venue-events', venueId],
    enabled: Boolean(venueId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('events')
        .select('*, venue:venues(*)')
        .eq('venue_id', venueId!)
        .eq('published', true)
        .is('cancelled_at', null)
        .gte('starts_at', new Date().toISOString())
        .order('starts_at');
      throwIfError(error);
      return (data ?? []) as EventListing[];
    },
  });
}

/** The member's own claim, if they have one. RLS already scopes this to them. */
export function useVenueClaim(venueId?: string, userId?: string) {
  return useQuery({
    queryKey: ['venue-claim', venueId, userId],
    enabled: Boolean(venueId && userId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('venue_claims')
        .select('*')
        .eq('venue_id', venueId!)
        .eq('user_id', userId!)
        .maybeSingle();
      throwIfError(error);
      return data;
    },
  });
}

/**
 * Claiming is idempotent on the server, so a double tap or a retry returns the
 * same code rather than issuing a second one. The client does not need to guard
 * against it; it only needs to invalidate so the code appears.
 */
export function useClaimVenuePerk(venueId?: string, userId?: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('claim_venue_perk', {
        target_venue: venueId!,
      });
      throwIfError(error);
      return data?.[0] ?? null;
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['venue-claim', venueId, userId] });
    },
  });
}
