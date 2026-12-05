import { useMemo } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarDays, ChevronRight, Flag, ListChecks } from 'lucide-react-native';

import { Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { Metric, SeatBar, StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import { useStaffCalendar, useEventSummaries, useStaffReports } from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import { BRAND_FONTS } from '@/lib/brand';
import { formatLabel, reportReasonLabel } from '@/lib/labels';
import { eventDay, eventMonth, eventTime, eventWallClock } from '@/lib/time';

export default function StaffOverviewScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const router = useRouter();
  const calendar = useStaffCalendar();
  const reports = useStaffReports();

  const today = useMemo(() => {
    const now = Date.now();
    // "Today at the venue" is a local-calendar question, not a 24-hour window:
    // tomorrow at 09:30 is not happening today just because it is inside the
    // next 24 hours, and a meetup that runs past midnight still is.
    const todayLocal = eventWallClock(new Date(now).toISOString()).date;
    const rows = (calendar.data ?? []).filter((event) => !event.cancelled_at);
    return {
      upcoming: rows
        .filter((event) => new Date(event.ends_at).getTime() >= now)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
      today: rows.filter((event) => {
        if (new Date(event.ends_at).getTime() < now) return false;
        const startLocal = eventWallClock(event.starts_at).date;
        const endLocal = eventWallClock(event.ends_at).date;
        return startLocal === todayLocal || endLocal === todayLocal;
      }),
    };
  }, [calendar.data]);

  const summaries = useEventSummaries(today.upcoming.map((event) => event.id));
  const unresolved = (reports.data ?? []).filter(
    (report) => report.status === 'open' || report.status === 'reviewing',
  );

  const totals = useMemo(() => {
    let filled = 0;
    let capacity = 0;
    let waitlisted = 0;
    let visible = 0;
    for (const event of today.upcoming) {
      filled += event.rsvp_count;
      capacity += event.capacity;
      const summary = summaries.data?.get(event.id);
      if (summary) {
        visible += 1;
        waitlisted += summary.waitlisted;
      }
    }
    return { filled, capacity, waitlisted, visible };
  }, [today.upcoming, summaries.data]);

  const loading = calendar.isLoading || reports.isLoading;

  return (
    <StaffPage
      title={es ? 'Resumen' : 'Overview'}
      subtitle={
        es
          ? 'Lo que viene, cuántos lugares están reservados y qué necesita una decisión hoy.'
          : 'What is coming up, how many seats are taken, and what needs a decision today.'
      }
      refreshing={calendar.isRefetching}
      onRefresh={() => {
        void calendar.refetch();
        void reports.refetch();
        void summaries.refetch();
      }}
    >
      {loading ? (
        <StateView loading message={es ? 'Cargando el resumen…' : 'Loading the overview…'} />
      ) : calendar.error || reports.error ? (
        <StateView
          error
          message={(calendar.error ?? reports.error)?.message ?? ''}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => {
            void calendar.refetch();
            void reports.refetch();
          }}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <Metric
              label={es ? 'Próximos' : 'Upcoming'}
              value={String(today.upcoming.length)}
              hint={es ? 'encuentros sin cancelar' : 'uncancelled meetups'}
            />
            <Metric
              label={es ? 'Reservado' : 'Booked'}
              value={`${totals.filled}/${totals.capacity}`}
              hint={
                totals.capacity
                  ? es
                    ? `${Math.round((totals.filled / totals.capacity) * 100)}% de los lugares`
                    : `${Math.round((totals.filled / totals.capacity) * 100)}% of seats`
                  : es
                    ? 'sin capacidad definida'
                    : 'no capacity set'
              }
            />
            <Metric
              label={es ? 'En espera' : 'Waitlisted'}
              value={totals.visible ? String(totals.waitlisted) : '—'}
              hint={
                totals.visible
                  ? es
                    ? 'personas en fila'
                    : 'people queued'
                  : es
                    ? 'no manejas estas listas'
                    : 'not your guest lists'
              }
              tone={totals.waitlisted > 0 ? 'attention' : 'default'}
            />
            <Metric
              label={es ? 'Reportes' : 'Reports'}
              value={String(unresolved.length)}
              hint={es ? 'sin resolver' : 'unresolved'}
              tone={unresolved.length > 0 ? 'attention' : 'good'}
            />
          </View>

          {today.today.length > 0 ? (
            <Panel navy>
              <View style={{ gap: 6 }}>
                <Copy light size={12} bold style={{ letterSpacing: 0.6, textTransform: 'uppercase' }}>
                  {es ? 'Hoy en el local' : 'At the venue today'}
                </Copy>
                <Text
                  accessibilityRole="header"
                  allowFontScaling={false}
                  style={{
                    fontFamily: BRAND_FONTS.heavy,
                    fontSize: 23,
                    lineHeight: 27,
                    letterSpacing: -0.6,
                    color: UI.onDark,
                  }}
                >
                  {today.today.length === 1
                    ? es
                      ? 'Un encuentro está por abrir'
                      : 'One meetup is about to open'
                    : es
                      ? `${today.today.length} encuentros por abrir`
                      : `${today.today.length} meetups about to open`}
                </Text>
              </View>
              {today.today.slice(0, 3).map((event) => (
                <Pressable
                  key={event.id}
                  accessibilityRole="button"
                  onPress={() => router.push(`/staff/event/${event.id}`)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 12,
                    paddingVertical: 10,
                  }}
                >
                  <ListChecks size={20} color={UI.onDark} strokeWidth={2} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Copy light bold lines={1}>
                      {es ? event.title_es : event.title_en}
                    </Copy>
                    <Copy light muted size={12.5}>
                      {eventTime(new Date(event.starts_at), language)} ·{' '}
                      {event.venue?.name ?? event.location_name}
                    </Copy>
                  </View>
                  <Copy light bold size={13}>
                    {es ? 'Check-in' : 'Check-in'}
                  </Copy>
                  <ChevronRight size={18} color={UI.onDarkMuted} />
                </Pressable>
              ))}
            </Panel>
          ) : null}

          <View style={{ gap: 12 }}>
            <SectionHeading
              title={es ? 'Lo que viene' : 'What is coming up'}
              action={es ? 'Ver todos' : 'See all'}
              onPress={() => router.push('/staff/events')}
            />

            {today.upcoming.length === 0 ? (
              <StateView
                icon={CalendarDays}
                message={
                  es
                    ? 'No hay encuentros programados. Crea la próxima fecha de una serie.'
                    : 'Nothing scheduled. Create the next date of a series.'
                }
              />
            ) : (
              <View style={{ gap: 10 }}>
                {today.upcoming.slice(0, 6).map((event) => {
                  const summary = summaries.data?.get(event.id);
                  return (
                    <Pressable
                      key={event.id}
                      accessibilityRole="button"
                      accessibilityLabel={es ? event.title_es : event.title_en}
                      onPress={() => router.push(`/staff/event/${event.id}`)}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 16,
                        padding: 16,
                        borderRadius: 16,
                        backgroundColor: UI.surface,
                        borderWidth: 1,
                        borderColor: UI.border,
                      }}
                    >
                      <View style={{ width: 48, alignItems: 'center' }}>
                        <Copy size={11} muted bold style={{ textTransform: 'uppercase' }}>
                          {eventMonth(new Date(event.starts_at), language)}
                        </Copy>
                        <Copy size={22} style={{ lineHeight: 26, fontFamily: BRAND_FONTS.heavy, letterSpacing: -0.6 }}>
                          {eventDay(new Date(event.starts_at), language)}
                        </Copy>
                      </View>
                      <View style={{ flex: 1, gap: 6 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <Copy bold lines={2} style={{ flexShrink: 1 }}>
                            {es ? event.title_es : event.title_en}
                          </Copy>
                          {!event.published ? (
                            <StatusChip label={es ? 'Borrador' : 'Draft'} tone="draft" />
                          ) : null}
                        </View>
                        <Copy size={12.5} muted lines={1}>
                          {eventTime(new Date(event.starts_at), language)} ·{' '}
                          {event.venue?.name ?? event.location_name} ·{' '}
                          {formatLabel(event.format, language)}
                        </Copy>
                        <SeatBar filled={event.rsvp_count} capacity={event.capacity} />
                      </View>
                      <View style={{ alignItems: 'flex-end', gap: 4, minWidth: 92 }}>
                        <Copy size={13} bold>
                          {event.rsvp_count}/{event.capacity}
                        </Copy>
                        <Copy size={11.5} muted>
                          {summary
                            ? summary.waitlisted > 0
                              ? es
                                ? `${summary.waitlisted} en espera`
                                : `${summary.waitlisted} waiting`
                              : es
                                ? 'sin espera'
                                : 'no waitlist'
                            : es
                              ? 'sin acceso'
                              : 'no access'}
                        </Copy>
                      </View>
                      <ChevronRight size={18} color={UI.muted} strokeWidth={2} />
                    </Pressable>
                  );
                })}
              </View>
            )}
          </View>

          <View style={{ gap: 12 }}>
            <SectionHeading
              title={es ? 'Reportes sin resolver' : 'Unresolved reports'}
              action={reports.data?.length ? (es ? 'Moderar' : 'Moderate') : undefined}
              onPress={
                reports.data?.length ? () => router.push('/staff/moderation') : undefined
              }
            />
            {unresolved.length === 0 ? (
              <Panel>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Flag size={20} color={UI.tealDarker} strokeWidth={2} />
                  <Copy size={13.5} muted style={{ flex: 1 }}>
                    {es
                      ? 'Nada pendiente. Cuando alguien reporte algo, aparece aquí.'
                      : 'Nothing pending. When someone reports something, it lands here.'}
                  </Copy>
                </View>
              </Panel>
            ) : (
              <Panel>
                {unresolved.slice(0, 4).map((report) => (
                  <View key={report.id} style={{ gap: 3 }}>
                    <Copy bold size={14}>
                      {reportReasonLabel(report.reason, language)} · {report.reported_name ?? '—'}
                    </Copy>
                    <Copy size={12.5} muted lines={1}>
                      {report.details || (es ? 'Sin detalles' : 'No details')}
                    </Copy>
                  </View>
                ))}
              </Panel>
            )}
          </View>
        </>
      )}
    </StaffPage>
  );
}
