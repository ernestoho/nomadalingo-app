import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { CalendarDays, CalendarPlus, ChevronRight, MapPin } from 'lucide-react-native';
import { Button, Input, Label, TextField } from 'heroui-native';

import { Action, Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import {
  useEventSummaries,
  useStaffActions,
  useStaffCalendar,
  useStaffSeries,
  useStaffVenues,
  type StaffSeries,
} from '@/lib/data/staff';
import { useI18n } from '@/lib/i18n';
import {
  eventWallClock,
  formatCostDop,
  eventDay,
  eventMonth,
  eventTime,
} from '@/lib/time';
import { formatLabel, meetupErrorLabel, weekdayLabel } from '@/lib/labels';
import { BRAND_FONTS } from '@/lib/brand';

type Segment = 'upcoming' | 'drafts' | 'past';

export default function StaffEventsScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const router = useRouter();
  const calendar = useStaffCalendar();
  const series = useStaffSeries();
  const venues = useStaffVenues();
  const { publish } = useStaffActions();
  const [segment, setSegment] = useState<Segment>('upcoming');
  const [occurrence, setOccurrence] = useState<StaffSeries | null>(null);

  const groups = useMemo(() => {
    const now = Date.now();
    const rows = calendar.data ?? [];
    return {
      upcoming: rows
        .filter((event) => !event.cancelled_at && new Date(event.ends_at).getTime() >= now)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
      drafts: rows
        .filter((event) => !event.published && new Date(event.ends_at).getTime() >= now)
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
      past: rows
        .filter((event) => new Date(event.ends_at).getTime() < now)
        .sort((a, b) => b.starts_at.localeCompare(a.starts_at)),
    };
  }, [calendar.data]);

  const rows = groups[segment];
  const summaries = useEventSummaries(rows.slice(0, 40).map((event) => event.id));
  const loading = calendar.isLoading || series.isLoading || venues.isLoading;

  return (
    <StaffPage
      title={es ? 'Eventos y lugares' : 'Events & venues'}
      subtitle={
        es
          ? 'Publica, cambia una sola fecha, ajusta la capacidad o cancela. Cada fecha de una serie es su propio encuentro.'
          : 'Publish, edit a single date, change capacity or cancel. Each date in a series is its own meetup.'
      }
      refreshing={calendar.isRefetching}
      onRefresh={() => {
        void calendar.refetch();
        void series.refetch();
        void venues.refetch();
      }}
    >
      {loading ? (
        <StateView loading message={es ? 'Cargando el calendario…' : 'Loading the calendar…'} />
      ) : calendar.error ? (
        <StateView
          error
          message={calendar.error.message}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => void calendar.refetch()}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <SegmentPill
              label={es ? 'Próximos' : 'Upcoming'}
              count={groups.upcoming.length}
              active={segment === 'upcoming'}
              onPress={() => setSegment('upcoming')}
            />
            <SegmentPill
              label={es ? 'Borradores' : 'Drafts'}
              count={groups.drafts.length}
              active={segment === 'drafts'}
              onPress={() => setSegment('drafts')}
            />
            <SegmentPill
              label={es ? 'Pasados' : 'Past'}
              count={groups.past.length}
              active={segment === 'past'}
              onPress={() => setSegment('past')}
            />
          </View>

          {publish.error ? (
            <Copy size={13} style={{ color: UI.danger }}>
              {meetupErrorLabel(publish.error.message, language)}
            </Copy>
          ) : null}

          {rows.length === 0 ? (
            <StateView
              icon={CalendarDays}
              message={
                segment === 'drafts'
                  ? es
                    ? 'No hay borradores. Una fecha nueva nace como borrador para que revises el lugar y el costo antes de publicarla.'
                    : 'No drafts. A new date starts as a draft so you can check the venue and price before members see it.'
                  : segment === 'past'
                    ? es
                      ? 'Todavía no hay encuentros pasados.'
                      : 'No past meetups yet.'
                    : es
                      ? 'No hay encuentros programados.'
                      : 'Nothing scheduled.'
              }
            />
          ) : (
            <View style={{ gap: 10 }}>
              {rows.map((event) => {
                const summary = summaries.data?.get(event.id);
                const cancelled = Boolean(event.cancelled_at);
                const openEvent = () => router.push(`/staff/event/${event.id}`);
                const title = es ? event.title_es : event.title_en;
                return (
                  // Two hit targets, never nested: the row opens the meetup and
                  // the publish button publishes it. A button inside a pressable
                  // row relies on event propagation that React Native Web does
                  // not promise.
                  <View
                    key={event.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: 16,
                      padding: 16,
                      borderRadius: 16,
                      backgroundColor: UI.surface,
                      borderWidth: 1,
                      borderColor: UI.border,
                      opacity: cancelled ? 0.72 : 1,
                    }}
                  >
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={title}
                      onPress={openEvent}
                      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 16 }}
                    >
                      <View style={{ width: 52, alignItems: 'center' }}>
                        <Copy size={11} muted bold style={{ textTransform: 'uppercase' }}>
                          {eventMonth(new Date(event.starts_at), language)}
                        </Copy>
                        <Copy size={23} style={{ lineHeight: 27, fontFamily: BRAND_FONTS.display }}>
                          {eventDay(new Date(event.starts_at), language)}
                        </Copy>
                      </View>
                      <View style={{ flex: 1, gap: 5 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <Copy bold lines={2} style={{ flexShrink: 1 }}>
                            {title}
                          </Copy>
                          {cancelled ? (
                            <StatusChip label={es ? 'Cancelado' : 'Cancelled'} tone="danger" />
                          ) : event.published ? (
                            <StatusChip label={es ? 'Publicado' : 'Published'} tone="live" />
                          ) : (
                            <StatusChip label={es ? 'Borrador' : 'Draft'} tone="draft" />
                          )}
                        </View>
                        <Copy size={12.5} muted lines={1}>
                          {eventTime(new Date(event.starts_at), language)} ·{' '}
                          {event.venue?.name ?? event.location_name} · {event.area}
                        </Copy>
                        <Copy size={12} muted lines={1}>
                          {formatLabel(event.format, language)} ·{' '}
                          {formatCostDop(event.cost_dop, language)} · {event.rsvp_count}/
                          {event.capacity}
                          {summary && summary.waitlisted > 0
                            ? es
                              ? ` · ${summary.waitlisted} en espera`
                              : ` · ${summary.waitlisted} waiting`
                            : ''}
                        </Copy>
                      </View>
                    </Pressable>
                    {!event.published && !cancelled ? (
                      <Button
                        size="sm"
                        variant="secondary"
                        isDisabled={publish.isPending}
                        onPress={() => publish.mutate({ eventId: event.id, published: true })}
                        style={{ minHeight: 40, borderRadius: 999 }}
                      >
                        <Button.Label style={{ fontSize: 12.5 }}>
                          {es ? 'Publicar' : 'Publish'}
                        </Button.Label>
                      </Button>
                    ) : (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={title}
                        onPress={openEvent}
                        hitSlop={8}
                        style={{ padding: 4 }}
                      >
                        <ChevronRight size={18} color={UI.muted} strokeWidth={2} />
                      </Pressable>
                    )}
                  </View>
                );
              })}
            </View>
          )}

          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Series' : 'Series'} />
            <Copy size={13} muted>
              {es
                ? 'Una serie guarda el día y la hora. Cada fecha que creas es un encuentro aparte, con su propia capacidad y asistencia.'
                : 'A series holds the day and time. Every date you create is a separate meetup with its own capacity and attendance.'}
            </Copy>
            <OccurrenceForm
              key={occurrence?.id ?? 'none'}
              series={occurrence}
              events={calendar.data ?? []}
              onClose={() => setOccurrence(null)}
              onCreated={(id) => {
                setOccurrence(null);
                router.push(`/staff/event/${id}`);
              }}
            />
            {series.data?.length ? (
              <View style={{ gap: 10 }}>
                {series.data.map((row) => {
                  const ready = Boolean(row.start_time);
                  return (
                    <View
                      key={row.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 14,
                        padding: 16,
                        borderRadius: 16,
                        backgroundColor: UI.surface,
                        borderWidth: 1,
                        borderColor: UI.border,
                      }}
                    >
                      <View style={{ flex: 1, gap: 4 }}>
                        <Copy bold>{es ? row.title_es : row.title_en}</Copy>
                        <Copy size={12.5} muted>
                          {row.weekday === null ? '' : `${weekdayLabel(row.weekday, language)} · `}
                          {row.start_time ? row.start_time.slice(0, 5) : '—'} ·{' '}
                          {row.default_capacity ?? 12} {es ? 'lugares' : 'seats'} ·{' '}
                          {formatLabel(row.format, language)}
                        </Copy>
                        {!ready ? (
                          <Copy size={12} style={{ color: UI.danger }}>
                            {es
                              ? 'Falta la hora en la serie: no se puede crear una fecha.'
                              : 'The series has no start time, so a date cannot be created.'}
                          </Copy>
                        ) : null}
                      </View>
                      <Action
                        compact
                        secondary
                        disabled={!ready}
                        icon={CalendarPlus}
                        label={es ? 'Crear fecha' : 'Create date'}
                        onPress={() => setOccurrence(row)}
                      />
                    </View>
                  );
                })}
              </View>
            ) : (
              <Panel>
                <Copy size={13} muted>
                  {es ? 'Todavía no hay series.' : 'No series yet.'}
                </Copy>
              </Panel>
            )}
          </View>

          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Lugares' : 'Venues'} />
            {venues.data?.length ? (
              <View style={{ gap: 10 }}>
                {venues.data.map((venue) => {
                  const missing = [
                    venue.address ? null : es ? 'dirección' : 'address',
                    venue.entry_notes_es || venue.entry_notes_en
                      ? null
                      : es
                        ? 'entrada'
                        : 'entry',
                    venue.parking_notes_es || venue.parking_notes_en
                      ? null
                      : es
                        ? 'estacionamiento'
                        : 'parking',
                    venue.accessibility_notes_es || venue.accessibility_notes_en
                      ? null
                      : es
                        ? 'accesibilidad'
                        : 'accessibility',
                  ].filter((item): item is string => Boolean(item));
                  return (
                    <View
                      key={venue.id}
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 12,
                        padding: 16,
                        borderRadius: 16,
                        backgroundColor: UI.surface,
                        borderWidth: 1,
                        borderColor: UI.border,
                      }}
                    >
                      <MapPin size={18} color={UI.tealDarker} strokeWidth={2} />
                      <View style={{ flex: 1, gap: 3 }}>
                        <Copy bold>{venue.name}</Copy>
                        <Copy size={12.5} muted>
                          {venue.area}
                          {venue.address ? ` · ${venue.address}` : ''}
                        </Copy>
                        {missing.length > 0 ? (
                          <Copy size={12} style={{ color: '#8A5A19' }}>
                            {es ? 'Falta: ' : 'Missing: '}
                            {missing.join(', ')}
                          </Copy>
                        ) : null}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : (
              <Panel>
                <Copy size={13} muted>
                  {es ? 'Todavía no hay lugares.' : 'No venues yet.'}
                </Copy>
              </Panel>
            )}
          </View>
        </>
      )}
    </StaffPage>
  );
}

function defaultDateFor(series: StaffSeries, events: { series_id: string | null; starts_at: string }[]) {
  const latest = events
    .filter((event) => event.series_id === series.id)
    .map((event) => event.starts_at)
    .sort()
    .at(-1);
  const base = latest ? new Date(latest) : new Date();
  const next = new Date(base.getTime() + 7 * 24 * 60 * 60 * 1000);
  return eventWallClock(next.toISOString()).date;
}

/**
 * Creating a date is a small, infrequent task, so it happens inline under the
 * series instead of in a modal: the fields keep the same styling as the rest of
 * the dashboard, and on a phone the keyboard does not fight a portal.
 */
function OccurrenceForm({
  series,
  events,
  onClose,
  onCreated,
}: {
  series: StaffSeries | null;
  events: { series_id: string | null; starts_at: string }[];
  onClose: () => void;
  onCreated: (id: string) => void;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const { createOccurrence } = useStaffActions();
  const [date, setDate] = useState(series ? defaultDateFor(series, events) : '');
  const parsed = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;

  if (!series) return null;

  return (
    <Panel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <CalendarPlus size={18} color={UI.tealDarker} strokeWidth={2} />
        <View style={{ flex: 1, minWidth: 200, gap: 3 }}>
          <Copy bold>{es ? 'Nueva fecha' : 'New date'}</Copy>
          <Copy size={12.5} muted>
            {es ? series.title_es : series.title_en} ·{' '}
            {series.start_time ? series.start_time.slice(0, 5) : '—'}{' '}
            {es ? 'hora de Punta Cana' : 'Punta Cana time'} ·{' '}
            {series.default_capacity ?? 12} {es ? 'lugares' : 'seats'}
          </Copy>
        </View>
      </View>

      <TextField>
        <Label>{es ? 'Fecha (AAAA-MM-DD)' : 'Date (YYYY-MM-DD)'}</Label>
        <Input value={date} onChangeText={setDate} placeholder="2026-12-05" autoCapitalize="none" />
      </TextField>

      <Copy size={12} muted>
        {es
          ? 'Nace como borrador, con la hora y la capacidad de la serie. Revisa el lugar antes de publicarla.'
          : 'It starts as a draft, at the series time and capacity. Check the venue before publishing.'}
      </Copy>

      {createOccurrence.error ? (
        <Copy size={13} style={{ color: UI.danger }}>
          {meetupErrorLabel(createOccurrence.error.message, language)}
        </Copy>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        <Action
          compact
          icon={CalendarPlus}
          label={es ? 'Crear borrador' : 'Create draft'}
          disabled={!parsed || createOccurrence.isPending}
          onPress={() => {
            if (!parsed) return;
            createOccurrence.mutate(
              { seriesId: series.id, date: parsed },
              {
                onSuccess: (id) => {
                  if (typeof id === 'string') onCreated(id);
                },
              },
            );
          }}
        />
        <Action compact secondary label={es ? 'Cancelar' : 'Cancel'} onPress={onClose} />
      </View>
    </Panel>
  );
}

function SegmentPill({
  label,
  count,
  active,
  onPress,
}: {
  label: string;
  count: number;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Button
      size="sm"
      variant={active ? 'primary' : 'secondary'}
      onPress={onPress}
      style={{ minHeight: 40, borderRadius: 999 }}
    >
      <Button.Label numberOfLines={1} style={{ fontSize: 13 }}>
        {label}
        {count ? ` · ${count}` : ''}
      </Button.Label>
    </Button>
  );
}
