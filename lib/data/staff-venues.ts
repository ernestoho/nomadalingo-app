import type { Database, Enums, Tables } from '@/lib/database.types';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { supabase } from '@/lib/backend';
import { throwIfError } from '@/lib/data/mvp';

export type StaffVenueRow = Tables<'venues'>;
export type VenueKind = Enums<'venue_kind'>;
export type VenueClaimRow = Database['public']['Views']['venue_offer_claims']['Row'];

export type VenueDraft = {
  id?: string;
  name: string;
  area: string;
  address: string;
  kind: VenueKind;
  published: boolean;
  sponsored: boolean;
  perk_es: string;
  perk_en: string;
  terms_es: string;
  terms_en: string;
};

/**
 * Staff see drafts, because `venues_staff_read` says so. The directory query
 * filters to published, so this is the only place an unapproved partnership is
 * visible — which is exactly the point of the flag.
 */
export function useStaffVenueDirectory() {
  return useQuery({
    // Not `staff-venues`: `useStaffVenues` in staff.ts already owns that key
    // with a different ordering, and two queryFns under one key means whichever
    // mounts first silently decides what the other one shows.
    queryKey: ['staff-venue-directory'],
    queryFn: async (): Promise<StaffVenueRow[]> => {
      const { data, error } = await supabase
        .from('venues')
        .select('*')
        .order('published', { ascending: false })
        .order('name');
      throwIfError(error);
      return data ?? [];
    },
  });
}

/** Claims are readable by staff through `venue_claims_read`. */
export function useVenueClaims() {
  return useQuery({
    queryKey: ['staff-venue-claims'],
    queryFn: async (): Promise<VenueClaimRow[]> => {
      const { data, error } = await supabase
        .from('venue_offer_claims')
        .select('*')
        .order('claimed_at', { ascending: false })
        .limit(100);
      throwIfError(error);
      return data ?? [];
    },
  });
}

export function useStaffVenueActions() {
  const queryClient = useQueryClient();
  const refresh = async () => {
    await queryClient.invalidateQueries();
  };

  const save = useMutation({
    mutationFn: async (draft: VenueDraft) => {
      const row = {
        name: draft.name.trim(),
        area: draft.area.trim(),
        address: draft.address.trim(),
        kind: draft.kind,
        published: draft.published,
        sponsored: draft.sponsored,
        perk_es: draft.perk_es.trim(),
        perk_en: draft.perk_en.trim(),
        terms_es: draft.terms_es.trim(),
        terms_en: draft.terms_en.trim(),
      };

      if (draft.id) {
        const { error } = await supabase.from('venues').update(row).eq('id', draft.id);
        throwIfError(error);
        return draft.id;
      }

      const { data, error } = await supabase.from('venues').insert(row).select('id').single();
      throwIfError(error);
      return data?.id ?? null;
    },
    onSuccess: refresh,
  });

  /** One toggle, because that is how a partnership actually changes state. */
  const setStatus = useMutation({
    mutationFn: async (input: { venueId: string; published?: boolean; sponsored?: boolean }) => {
      const patch: Partial<Tables<'venues'>> = {};
      if (typeof input.published === 'boolean') patch.published = input.published;
      if (typeof input.sponsored === 'boolean') patch.sponsored = input.sponsored;
      const { error } = await supabase.from('venues').update(patch).eq('id', input.venueId);
      throwIfError(error);
    },
    onSuccess: refresh,
  });

  const remove = useMutation({
    mutationFn: async (venueId: string) => {
      const { error } = await supabase.from('venues').delete().eq('id', venueId);
      throwIfError(error);
    },
    onSuccess: refresh,
  });

  /**
   * Single-use, server-side. The client cannot mark a claim redeemed; it can
   * only ask, and the answer says which of the three cases it was.
   */
  const redeem = useMutation({
    mutationFn: async (code: string) => {
      const { data, error } = await supabase.rpc('redeem_venue_perk', {
        target_code: code.trim().toUpperCase(),
      });
      throwIfError(error);
      return data?.[0] ?? null;
    },
    onSuccess: refresh,
  });

  const linkEvent = useMutation({
    mutationFn: async (input: { eventId: string; venueId: string | null }) => {
      const { error } = await supabase.rpc('set_event_venue', {
        target_event_id: input.eventId,
        target_venue_id: input.venueId,
      });
      throwIfError(error);
    },
    onSuccess: refresh,
  });

  const deleteEvent = useMutation({
    mutationFn: async (eventId: string) => {
      const { error } = await supabase.rpc('delete_event', { target_event_id: eventId });
      throwIfError(error);
    },
    onSuccess: refresh,
  });

  return { save, setStatus, remove, redeem, linkEvent, deleteEvent };
}
