import { useEffect } from 'react';
import { AppState, Platform } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';

import { useAuth } from '@/lib/auth';

/**
 * Keeps an open screen honest after someone else changes the data.
 *
 * The dashboard and the member app are the same deployment talking to the same
 * tables: staff publish, cancel, reschedule, open a venue, check someone in,
 * and the member looking at Inicio should see it without a reload. Navigation
 * already refreshes (every screen calls `useRefreshOnFocus`), which covers
 * moving between routes in one session. This covers the other case — two
 * windows, or a member sitting still on a screen while staff act.
 *
 * Mechanism: revalidate the mounted queries on a short interval, but only for
 * data staff can change, and only while the surface is visible. This needs no
 * backend configuration, so it works on the current project as deployed.
 * Postgres `postgres_changes` would be instant; it is deliberately not wired
 * up because none of these tables are in the `supabase_realtime` publication
 * yet, and a subscription that never fires is worse than an honest poll.
 */
const POLL_MS = 15_000;

/** Query roots the dashboard (or another member) can change under your feet. */
const LIVE_ROOTS = [
  'events',
  'explore-events',
  'event',
  'event-slug',
  'event-seat',
  'my-events',
  'met-attendees',
  'event-summaries',
  'venues',
  'venue',
  'people',
  'profile',
  'activity',
  'staff-calendar',
  'staff-event',
  'staff-series',
  'staff-venues',
  'staff-roster',
  'staff-reports',
] as const;

function isVisible() {
  if (Platform.OS !== 'web') return AppState.currentState === 'active';
  return typeof document === 'undefined' || document.visibilityState === 'visible';
}

export function useLiveUpdates() {
  const queryClient = useQueryClient();
  const { user } = useAuth();

  useEffect(() => {
    if (!user) return undefined;

    const revalidate = () => {
      if (!isVisible()) return;
      for (const root of LIVE_ROOTS) {
        void queryClient.invalidateQueries({ queryKey: [root] });
      }
    };

    const timer = setInterval(revalidate, POLL_MS);
    const subscription =
      Platform.OS === 'web'
        ? null
        : AppState.addEventListener('change', (state) => {
            if (state === 'active') revalidate();
          });

    return () => {
      clearInterval(timer);
      subscription?.remove();
    };
  }, [queryClient, user]);
}
