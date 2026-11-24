import { useMemo } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ChevronRight, Users } from 'lucide-react-native';

import { Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { StaffPage } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import { useEventSummaries, useStaffCalendar } from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import { eventDateLong, eventTime } from '@/lib/time';

export default function StaffAttendeesScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const router = useRouter();
  const calendar = useStaffCalendar();

  const { upcoming, recent } = useMemo(() => {
    const now = Date.now();
    const rows = (calendar.data ?? []).filter((event) => !event.cancelled_at);
    return {
      upcoming: rows
        .filter((event) => new Date(event.ends_at).getTime() >= now)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at))
        .slice(0, 12),
      recent: rows
        .filter((event) => new Date(event.ends_at).getTime() < now)
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at))
        .slice(0, 8),
    };
  }, [calendar.data]);

  const summaries = useEventSummaries([...upcoming, ...recent].map((event) => event.id));

  const renderRow = (event: (typeof upcoming)[number]) => {
    const summary = summaries.data?.get(event.id);
    return (
      <Pressable
        key={event.id}
        accessibilityRole="button"
        accessibilityLabel={es ? event.title_es : event.title_en}
        onPress={() => router.push(`/staff/event/${event.id}` as never)}
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 14,
          padding: 16,
          borderRadius: 20,
          backgroundColor: UI.surface,
          borderWidth: 1,
          borderColor: UI.border,
        }}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Copy bold>{es ? event.title_es : event.title_en}</Copy>
          <Copy size={12.5} muted>
            {eventDateLong(new Date(event.starts_at), language)} ·{' '}
            {eventTime(new Date(event.starts_at), language)} · {event.venue?.name ?? event.location_name}
          </Copy>
          <Copy size={12.5} muted>
            {summary
              ? es
                ? `${summary.confirmed} con lugar · ${summary.waitlisted} en espera · ${summary.checkedIn} con check-in`
                : `${summary.confirmed} confirmed · ${summary.waitlisted} waiting · ${summary.checkedIn} checked in`
              : es
                ? 'No manejas la lista de este encuentro.'
                : 'You do not run this guest list.'}
          </Copy>
        </View>
        <ChevronRight size={18} color={UI.muted} strokeWidth={2} />
      </Pressable>
    );
  };

  return (
    <StaffPage
      title={es ? 'Asistentes' : 'Attendees'}
      subtitle={
        es
          ? 'Quién tiene lugar, quién espera y quién llegó. El check-in abre la lista de cada encuentro.'
          : 'Who has a seat, who is waiting and who turned up. Check-in opens each meetup’s roster.'
      }
      refreshing={calendar.isRefetching}
      onRefresh={() => {
        void calendar.refetch();
        void summaries.refetch();
      }}
    >
      {calendar.isLoading ? (
        <StateView loading message={es ? 'Cargando asistentes…' : 'Loading attendees…'} />
      ) : calendar.error ? (
        <StateView
          error
          message={calendar.error.message}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void calendar.refetch()}
        />
      ) : (
        <>
          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Próximos encuentros' : 'Upcoming meetups'} />
            {upcoming.length === 0 ? (
              <StateView
                icon={Users}
                message={es ? 'No hay encuentros por delante.' : 'No meetups ahead.'}
              />
            ) : (
              <View style={{ gap: 10 }}>{upcoming.map(renderRow)}</View>
            )}
          </View>

          {recent.length > 0 ? (
            <View style={{ gap: 12 }}>
              <SectionHeading title={es ? 'Ya pasaron' : 'Already happened'} />
              <View style={{ gap: 10 }}>{recent.map(renderRow)}</View>
            </View>
          ) : null}

          <Panel>
            <Copy size={12.5} muted>
              {es
                ? 'Un anfitrión ve la lista de su encuentro. Un moderador ve los reportes, no las listas: si necesitas que alguien entre a un check-in, asígnale el rol de anfitrión en ese encuentro.'
                : 'A host sees their own roster. A moderator sees reports, not guest lists: if someone needs to work a check-in, assign them host on that meetup.'}
            </Copy>
          </Panel>
        </>
      )}
    </StaffPage>
  );
}
