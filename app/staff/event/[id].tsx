import { useEffect, useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  CalendarClock,
  CheckCircle2,
  ExternalLink,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  UserPlus,
  XCircle,
} from 'lucide-react-native';
import { Button, Input, Label, TextField } from 'heroui-native';

import { ConfirmAction } from '@/components/ConfirmAction';
import { Action, Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { SeatBar, StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import { useAuth } from '@/lib/auth';
import {
  useEventRoster,
  useMemberSearch,
  useStaffActions,
  useStaffEvent,
  useStaffSeries,
  type RosterRow,
} from '@/lib/data/staff';
import {
  useStaffVenueActions,
  useStaffVenueDirectory,
} from '@/lib/data/staff-venues';
import { useI18n } from '@/lib/i18n';
import { comfortLabel, formatLabel, languagesLabel, meetupErrorLabel } from '@/lib/labels';
import {
  eventDateLong,
  eventTime,
  eventWallClock,
  formatCostDop,
  wallClockToIso,
} from '@/lib/time';
import { BRAND_FONTS, BRAND_LINKS } from '@/lib/brand';

export default function StaffEventScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { language } = useI18n();
  const es = language === 'es';
  const router = useRouter();
  const event = useStaffEvent(id);
  const series = useStaffSeries();
  const roster = useEventRoster(id);
  const { publish, setCapacity } = useStaffActions();

  const data = event.data;
  const [capacityDraft, setCapacityDraft] = useState<number | null>(null);
  useEffect(() => {
    if (data) setCapacityDraft(data.capacity);
  }, [data]);

  const groups = useMemo(() => {
    const rows = roster.data ?? [];
    return {
      confirmed: rows
        .filter((row) => row.status === 'confirmed')
        .sort((a, b) => Number(Boolean(b.checked_in_at)) - Number(Boolean(a.checked_in_at))),
      waitlisted: rows
        .filter((row) => row.status === 'waitlisted')
        .sort((a, b) => (a.queue_position ?? 0) - (b.queue_position ?? 0)),
      checkedIn: rows.filter((row) => row.checked_in_at).length,
    };
  }, [roster.data]);

  if (event.isLoading) {
    return (
      <StaffPage title={es ? 'Encuentro' : 'Meetup'}>
        <StateView loading message={es ? 'Cargando el encuentro…' : 'Loading the meetup…'} />
      </StaffPage>
    );
  }

  if (event.error || !data) {
    return (
      <StaffPage title={es ? 'Encuentro' : 'Meetup'}>
        <StateView
          error
          message={
            event.error
              ? meetupErrorLabel(event.error.message, language)
              : es
                ? 'Ese encuentro ya no existe.'
                : 'That meetup no longer exists.'
          }
          actionLabel={es ? 'Volver' : 'Go back'}
          onAction={() => router.replace('/staff/events')}
        />
      </StaffPage>
    );
  }

  const cancelled = Boolean(data.cancelled_at);
  const seriesRow = series.data?.find((row) => row.id === data.series_id) ?? null;
  const rosterError = roster.error ? meetupErrorLabel(roster.error.message, language) : null;

  return (
    <StaffPage
      title={es ? data.title_es : data.title_en}
      subtitle={`${eventDateLong(new Date(data.starts_at), language)} · ${eventTime(
        new Date(data.starts_at),
        language,
      )} · ${es ? 'hora de Punta Cana' : 'Punta Cana time'}`}
      action={
        <Button
          size="sm"
          variant="secondary"
          onPress={() => router.replace('/staff/events')}
          style={{ minHeight: 40, borderRadius: 999 }}
        >
          <ArrowLeft size={16} color={UI.ink} strokeWidth={2.2} />
          <Button.Label style={{ fontSize: 12.5 }}>{es ? 'Calendario' : 'Calendar'}</Button.Label>
        </Button>
      }
      refreshing={event.isRefetching || roster.isRefetching}
      onRefresh={() => {
        void event.refetch();
        void roster.refetch();
      }}
    >
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        {cancelled ? (
          <StatusChip label={es ? 'Cancelado' : 'Cancelled'} tone="danger" />
        ) : data.published ? (
          <StatusChip label={es ? 'Publicado' : 'Published'} tone="live" />
        ) : (
          <StatusChip label={es ? 'Borrador' : 'Draft'} tone="draft" />
        )}
        <StatusChip label={formatLabel(data.format, language)} />
        {seriesRow ? (
          <StatusChip
            label={`${es ? 'Serie' : 'Series'} · ${seriesRow.start_time?.slice(0, 5) ?? ''}`}
          />
        ) : null}
        {data.public_slug ? (
          <Pressable
            accessibilityRole="link"
            onPress={() => void Linking.openURL(`${BRAND_LINKS.web}/e/${data.public_slug}`)}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4 }}
          >
            <ExternalLink size={13} color={UI.tealDarker} strokeWidth={2.2} />
            <Copy size={12.5} bold style={{ color: UI.tealDarker }}>
              {es ? 'Página pública' : 'Public page'}
            </Copy>
          </Pressable>
        ) : null}
      </View>

      <Panel>
        <View style={{ flexDirection: 'row', gap: 18, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 200, gap: 4 }}>
            <Copy size={11.5} muted bold style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {es ? 'Lugar' : 'Venue'}
            </Copy>
            <Copy bold>{data.venue?.name ?? data.location_name}</Copy>
            <Copy size={12.5} muted>
              {[data.venue?.address, data.area].filter(Boolean).join(' · ')}
            </Copy>
          </View>
          <View style={{ flex: 1, minWidth: 160, gap: 4 }}>
            <Copy size={11.5} muted bold style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {es ? 'Costo' : 'Cost'}
            </Copy>
            <Copy bold>{formatCostDop(data.cost_dop, language)}</Copy>
            <Copy size={12.5} muted>
              {es ? 'Idiomas' : 'Languages'}: {languagesLabel(data.languages, language)}
            </Copy>
          </View>
          <View style={{ flex: 1, minWidth: 170, gap: 6 }}>
            <Copy size={11.5} muted bold style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
              {es ? 'Lugares' : 'Seats'}
            </Copy>
            <Copy bold size={20} style={{ fontFamily: BRAND_FONTS.display }}>
              {data.rsvp_count} / {data.capacity}
            </Copy>
            <SeatBar filled={data.rsvp_count} capacity={data.capacity} />
          </View>
        </View>
      </Panel>

      {cancelled ? (
        <Panel>
          <Copy bold style={{ color: UI.danger }}>
            {es ? 'Este encuentro está cancelado.' : 'This meetup is cancelled.'}
          </Copy>
          <Copy size={13} muted>
            {es ? data.cancel_reason_es || 'Sin motivo registrado.' : data.cancel_reason_en || 'No reason recorded.'}
          </Copy>
        </Panel>
      ) : (
        <>
          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Publicación y capacidad' : 'Publishing and capacity'} />
            <Panel>
              <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
                <View style={{ flex: 1, minWidth: 220, gap: 4 }}>
                  <Copy bold>
                    {data.published
                      ? es
                        ? 'Visible para los miembros'
                        : 'Visible to members'
                      : es
                        ? 'Solo lo ve el equipo'
                        : 'Only the team can see it'}
                  </Copy>
                  <Copy size={12.5} muted>
                    {data.published
                      ? es
                        ? 'Aparece en Explorar y tiene página pública.'
                        : 'It shows in Explore and has a public page.'
                      : es
                        ? 'Revisa lugar y costo antes de publicar.'
                        : 'Check the venue and price before publishing.'}
                  </Copy>
                </View>
                <Action
                  compact
                  secondary={data.published}
                  disabled={publish.isPending}
                  label={data.published ? (es ? 'Despublicar' : 'Unpublish') : es ? 'Publicar' : 'Publish'}
                  onPress={() => publish.mutate({ eventId: data.id, published: !data.published })}
                />
              </View>

              <View
                style={{
                  flexDirection: 'row',
                  gap: 14,
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  borderTopWidth: 1,
                  borderTopColor: UI.border,
                  paddingTop: 16,
                }}
              >
                <View style={{ flex: 1, minWidth: 220, gap: 3 }}>
                  <Copy bold>{es ? 'Capacidad' : 'Capacity'}</Copy>
                  <Copy size={12.5} muted>
                    {es
                      ? 'Subirla sienta a la lista de espera en el mismo momento.'
                      : 'Raising it seats the waitlist right away.'}
                  </Copy>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <StepButton
                    icon={Minus}
                    label={es ? 'Quitar un lugar' : 'Remove a seat'}
                    disabled={setCapacity.isPending || (capacityDraft ?? data.capacity) <= 1}
                    onPress={() => {
                      const next = Math.max(1, (capacityDraft ?? data.capacity) - 1);
                      setCapacityDraft(next);
                      setCapacity.mutate({ eventId: data.id, capacity: next });
                    }}
                  />
                  <Copy bold size={18} style={{ minWidth: 34, textAlign: 'center' }}>
                    {capacityDraft ?? data.capacity}
                  </Copy>
                  <StepButton
                    icon={Plus}
                    label={es ? 'Añadir un lugar' : 'Add a seat'}
                    disabled={setCapacity.isPending}
                    onPress={() => {
                      const next = (capacityDraft ?? data.capacity) + 1;
                      setCapacityDraft(next);
                      setCapacity.mutate({ eventId: data.id, capacity: next });
                    }}
                  />
                </View>
              </View>
              {setCapacity.error ? (
                <Copy size={12.5} style={{ color: UI.danger }}>
                  {meetupErrorLabel(setCapacity.error.message, language)}
                </Copy>
              ) : null}
            </Panel>
          </View>

          <ReschedulePanel eventId={data.id} startsAt={data.starts_at} endsAt={data.ends_at} />

          <VenueLinkPanel
            eventId={data.id}
            currentVenueId={data.venue_id}
            eventPublished={data.published && !cancelled}
          />

          <CancelPanel
            eventId={data.id}
            canceled={cancelled}
            rsvpCount={data.rsvp_count}
          />

          {cancelled ? null : (
            <DeletePanel
              eventId={data.id}
              rsvpCount={data.rsvp_count}
              onDeleted={() => router.replace('/staff/events')}
            />
          )}
        </>
      )}

      <View style={{ gap: 12 }}>
        <SectionHeading
          title={es ? 'Lista y check-in' : 'Roster and check-in'}
          action={es ? 'Actualizar' : 'Refresh'}
          onPress={() => void roster.refetch()}
        />
        {rosterError ? (
          <Panel>
            <Copy size={13} muted>
              {rosterError}
            </Copy>
          </Panel>
        ) : roster.isLoading ? (
          <StateView loading message={es ? 'Cargando la lista…' : 'Loading the roster…'} />
        ) : (
          <>
            <Copy size={12.5} muted>
              {es
                ? `${groups.confirmed.length} con lugar · ${groups.waitlisted.length} en espera · ${groups.checkedIn} con check-in`
                : `${groups.confirmed.length} confirmed · ${groups.waitlisted.length} waiting · ${groups.checkedIn} checked in`}
            </Copy>
            <View style={{ gap: 8 }}>
              {groups.confirmed.map((row) => (
                <RosterCard key={row.user_id} eventId={data.id} row={row} language={language} />
              ))}
              {groups.confirmed.length === 0 ? (
                <Panel>
                  <Copy size={13} muted>
                    {es ? 'Nadie ha reservado todavía.' : 'Nobody has reserved yet.'}
                  </Copy>
                </Panel>
              ) : null}
            </View>

            {groups.waitlisted.length > 0 ? (
              <View style={{ gap: 8 }}>
                <Copy size={12.5} bold muted style={{ textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  {es ? 'Lista de espera' : 'Waitlist'}
                </Copy>
                {groups.waitlisted.map((row) => (
                  <RosterCard key={row.user_id} eventId={data.id} row={row} language={language} />
                ))}
              </View>
            ) : null}

            {cancelled ? null : (
              <WalkInPanel eventId={data.id} roster={roster.data ?? []} />
            )}
          </>
        )}
      </View>
    </StaffPage>
  );
}

function StepButton({
  icon: Icon,
  label,
  onPress,
  disabled,
}: {
  icon: typeof Minus;
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={{
        width: 48,
        height: 48,
        borderRadius: 14,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: disabled ? UI.border : UI.tealLight,
      }}
    >
      <Icon size={20} strokeWidth={2.4} color={disabled ? UI.muted : UI.tealDarker} />
    </Pressable>
  );
}

function ReschedulePanel({
  eventId,
  startsAt,
  endsAt,
}: {
  eventId: string;
  startsAt: string;
  endsAt: string;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const { reschedule } = useStaffActions();
  const wall = eventWallClock(startsAt);
  const [date, setDate] = useState(wall.date);
  const [time, setTime] = useState(wall.time);
  const durationMinutes = Math.max(
    15,
    Math.round((new Date(endsAt).getTime() - new Date(startsAt).getTime()) / 60000),
  );
  const nextStart = wallClockToIso(date, time);
  const unchanged = Boolean(nextStart && eventWallClock(nextStart).date === wall.date && eventWallClock(nextStart).time === wall.time);

  useEffect(() => {
    const next = eventWallClock(startsAt);
    setDate(next.date);
    setTime(next.time);
  }, [startsAt]);

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading title={es ? 'Cambiar esta fecha' : 'Change this date'} />
      <Panel>
        <Copy size={12.5} muted>
          {es
            ? 'Mueve solo esta fecha. Las demás de la serie, su capacidad y su asistencia no cambian.'
            : 'Moves only this date. The other dates in the series, their capacity and attendance stay untouched.'}
        </Copy>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          <TextField style={{ flex: 1, minWidth: 150 }}>
            <Label>{es ? 'Fecha (AAAA-MM-DD)' : 'Date (YYYY-MM-DD)'}</Label>
            <Input value={date} onChangeText={setDate} autoCapitalize="none" placeholder="2026-12-05" />
          </TextField>
          <TextField style={{ flex: 1, minWidth: 120 }}>
            <Label>{es ? 'Hora (HH:MM)' : 'Time (HH:MM)'}</Label>
            <Input value={time} onChangeText={setTime} autoCapitalize="none" placeholder="09:30" />
          </TextField>
        </View>
        <Copy size={12} muted>
          {es ? 'Hora de Punta Cana ·' : 'Punta Cana time ·'} {durationMinutes} min
        </Copy>
        {reschedule.error ? (
          <Copy size={12.5} style={{ color: UI.danger }}>
            {meetupErrorLabel(reschedule.error.message, language)}
          </Copy>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
          <Action
            compact
            secondary
            icon={CalendarClock}
            disabled={!nextStart || unchanged || reschedule.isPending}
            label={es ? 'Guardar nueva hora' : 'Save new time'}
            onPress={() => {
              if (!nextStart) return;
              reschedule.mutate({
                eventId,
                startsAt: nextStart,
                endsAt: new Date(new Date(nextStart).getTime() + durationMinutes * 60000).toISOString(),
              });
            }}
          />
          <Action
            compact
            ghost
            disabled={unchanged}
            label={es ? 'Descartar' : 'Discard'}
            onPress={() => {
              setDate(wall.date);
              setTime(wall.time);
            }}
          />
        </View>
      </Panel>
    </View>
  );
}

function VenueLinkPanel({
  eventId,
  currentVenueId,
  eventPublished,
}: {
  eventId: string;
  currentVenueId: string | null;
  eventPublished: boolean;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const directory = useStaffVenueDirectory();
  const { linkEvent } = useStaffVenueActions();
  const venues = directory.data ?? [];
  const blocked = venues.filter((venue) => eventPublished && !venue.published);

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading title={es ? 'Lugar del encuentro' : 'Meetup venue'} />
      <Panel>
        <Copy size={12.5} muted>
          {es
            ? 'Vincular el encuentro a un lugar hace que aparezca en su página, con dirección y cómo llegar. Un encuentro publicado no puede apuntar a un lugar oculto: los miembros no verían el lugar.'
            : 'Linking the meetup to a venue puts it on that venue’s page, with the address and directions. A published meetup cannot point at a hidden venue: members would not see the venue at all.'}
        </Copy>

        {directory.isLoading ? (
          <StateView loading message={es ? 'Cargando los lugares…' : 'Loading the venues…'} />
        ) : (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <VenueChoice
              label={es ? 'Sin lugar' : 'No venue'}
              active={!currentVenueId}
              disabled={linkEvent.isPending}
              onPress={() => linkEvent.mutate({ eventId, venueId: null })}
            />
            {venues.map((venue) => {
              const disabled = linkEvent.isPending || (eventPublished && !venue.published);
              return (
                <VenueChoice
                  key={venue.id}
                  label={`${venue.name}${venue.published ? '' : es ? ' · oculto' : ' · hidden'}`}
                  hint={venue.area}
                  active={currentVenueId === venue.id}
                  disabled={disabled}
                  onPress={() => linkEvent.mutate({ eventId, venueId: venue.id })}
                />
              );
            })}
          </View>
        )}

        {blocked.length > 0 ? (
          <Copy size={12} style={{ color: '#8A5A19' }}>
            {es
              ? `${blocked.length} lugar(es) oculto(s) no se pueden elegir mientras el encuentro esté publicado. Publica el lugar primero.`
              : `${blocked.length} hidden venue(s) cannot be chosen while the meetup is published. Publish the venue first.`}
          </Copy>
        ) : null}

        {linkEvent.error ? (
          <Copy size={12.5} style={{ color: UI.danger }}>
            {meetupErrorLabel(linkEvent.error.message, language)}
          </Copy>
        ) : null}
      </Panel>
    </View>
  );
}

function VenueChoice({
  label,
  hint,
  active,
  disabled,
  onPress,
}: {
  label: string;
  hint?: string;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, disabled }}
      onPress={onPress}
      disabled={disabled}
      style={{
        minHeight: 44,
        justifyContent: 'center',
        gap: 1,
        paddingHorizontal: 14,
        paddingVertical: 9,
        borderRadius: 16,
        borderWidth: 1,
        borderColor: active ? UI.tealDarker : UI.border,
        backgroundColor: active ? UI.tealDarker : UI.surface,
        opacity: disabled ? 0.45 : 1,
      }}
    >
      <Copy size={13} bold style={{ color: active ? UI.onDark : UI.ink }}>
        {label}
      </Copy>
      {hint ? (
        <Copy size={11} style={{ color: active ? UI.onDark : UI.muted, opacity: active ? 0.8 : 1 }}>
          {hint}
        </Copy>
      ) : null}
    </Pressable>
  );
}

function DeletePanel({
  eventId,
  rsvpCount,
  onDeleted,
}: {
  eventId: string;
  rsvpCount: number;
  onDeleted: () => void;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const { deleteEvent } = useStaffVenueActions();
  const [confirming, setConfirming] = useState(false);
  const blocked = rsvpCount > 0;

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading title={es ? 'Eliminar' : 'Delete'} />
      <Panel>
        <Copy size={12.5} muted>
          {blocked
            ? es
              ? `Este encuentro tiene ${rsvpCount} reserva(s). Eliminarlo las borraría sin avisar a nadie, así que está bloqueado: cancélalo arriba, y los miembros reciben el aviso.`
              : `This meetup has ${rsvpCount} reservation(s). Deleting it would erase them with no notice to anyone, so it is blocked: cancel it above and members are told.`
            : es
              ? 'Eliminar borra el encuentro definitivamente. Un borrador vacío o un encuentro que nadie reservó se limpia así; uno con reservas se cancela.'
              : 'Deleting removes the meetup for good. An empty draft, or a meetup nobody reserved, is cleaned up this way; one with reservations is cancelled instead.'}
        </Copy>
        {deleteEvent.error ? (
          <Copy size={12.5} style={{ color: UI.danger }}>
            {meetupErrorLabel(deleteEvent.error.message, language)}
          </Copy>
        ) : null}
        <View>
          <Action
            compact
            danger
            icon={Trash2}
            disabled={blocked}
            label={es ? 'Eliminar el encuentro' : 'Delete the meetup'}
            onPress={() => setConfirming(true)}
          />
        </View>
      </Panel>
      <ConfirmAction
        open={confirming}
        onClose={() => setConfirming(false)}
        pending={deleteEvent.isPending}
        title={es ? '¿Eliminar este encuentro?' : 'Delete this meetup?'}
        message={
          es
            ? 'Se borra la fila y todo lo que cuelga de ella: lista de espera, asistencia, personal asignado y notificaciones en cola. Esto no se puede deshacer.'
            : 'The row and everything hanging off it are removed: waitlist, attendance, assigned staff and queued notifications. This cannot be undone.'
        }
        confirmLabel={es ? 'Sí, eliminar' : 'Yes, delete'}
        cancelLabel={es ? 'Mantenerlo' : 'Keep it'}
        onConfirm={() =>
          deleteEvent.mutate(eventId, {
            onSuccess: () => {
              setConfirming(false);
              onDeleted();
            },
          })
        }
      />
    </View>
  );
}

function CancelPanel({
  eventId,
  canceled,
  rsvpCount,
}: {
  eventId: string;
  canceled: boolean;
  rsvpCount: number;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const { cancelEvent } = useStaffActions();
  const [reasonEs, setReasonEs] = useState('');
  const [reasonEn, setReasonEn] = useState('');
  const [confirming, setConfirming] = useState(false);

  if (canceled) return null;

  return (
    <View style={{ gap: 12 }}>
      <SectionHeading title={es ? 'Cancelar' : 'Cancel'} />
      <Panel>
        <Copy size={12.5} muted>
          {es
            ? `Cancela el encuentro y avisa a ${rsvpCount} persona(s) con lugar. No se puede deshacer.`
            : `Cancels the meetup and tells the ${rsvpCount} confirmed member(s). It cannot be undone.`}
        </Copy>
        <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
          <TextField style={{ flex: 1, minWidth: 200 }}>
            <Label>{es ? 'Motivo en español' : 'Reason in Spanish'}</Label>
            <Input value={reasonEs} onChangeText={setReasonEs} placeholder="Se suspende por lluvia" />
          </TextField>
          <TextField style={{ flex: 1, minWidth: 200 }}>
            <Label>{es ? 'Motivo en inglés' : 'Reason in English'}</Label>
            <Input value={reasonEn} onChangeText={setReasonEn} placeholder="Cancelled because of rain" />
          </TextField>
        </View>
        {cancelEvent.error ? (
          <Copy size={12.5} style={{ color: UI.danger }}>
            {meetupErrorLabel(cancelEvent.error.message, language)}
          </Copy>
        ) : null}
        <View>
          <Action
            compact
            danger
            icon={XCircle}
            label={es ? 'Cancelar el encuentro' : 'Cancel the meetup'}
            onPress={() => setConfirming(true)}
          />
        </View>
      </Panel>
      <ConfirmAction
        open={confirming}
        onClose={() => setConfirming(false)}
        pending={cancelEvent.isPending}
        title={es ? '¿Cancelar este encuentro?' : 'Cancel this meetup?'}
        message={
          es
            ? `Los ${rsvpCount} miembros con lugar reciben el aviso y su reserva se libera. Esto no se puede deshacer.`
            : `The ${rsvpCount} confirmed members are notified and their seat is released. This cannot be undone.`
        }
        confirmLabel={es ? 'Sí, cancelar' : 'Yes, cancel'}
        cancelLabel={es ? 'Mantenerlo' : 'Keep it'}
        onConfirm={() => {
          cancelEvent.mutate(
            { eventId, reasonEs: reasonEs.trim(), reasonEn: reasonEn.trim() },
            { onSuccess: () => setConfirming(false) },
          );
        }}
      />
    </View>
  );
}

function RosterCard({
  eventId,
  row,
  language,
}: {
  eventId: string;
  row: RosterRow;
  language: 'es' | 'en';
}) {
  const es = language === 'es';
  const { checkIn, undoCheckIn } = useStaffActions();
  const pending = checkIn.isPending || undoCheckIn.isPending;
  const checkedIn = Boolean(row.checked_in_at);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 14,
        borderRadius: 20,
        backgroundColor: checkedIn ? UI.tealLight : UI.surface,
        borderWidth: 1,
        borderColor: checkedIn ? UI.teal : UI.border,
        minHeight: 76,
      }}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <Copy bold size={15}>
          {row.display_name}
        </Copy>
        <Copy size={12} muted>
          {row.status === 'waitlisted'
            ? es
              ? `En espera · posición ${row.queue_position ?? '—'}`
              : `Waiting · position ${row.queue_position ?? '—'}`
            : `${languagesLabel(row.learning_languages, language)} · ${comfortLabel(
                row.comfort_level,
                language,
              )}`}
        </Copy>
        {checkedIn && row.checked_in_at ? (
          <Copy size={11.5} bold style={{ color: UI.tealDarker }}>
            {es ? 'Check-in ' : 'Checked in '}
            {eventTime(new Date(row.checked_in_at), language)}
          </Copy>
        ) : null}
      </View>

      {checkedIn ? (
        <Button
          size="sm"
          variant="secondary"
          isDisabled={pending}
          onPress={() => undoCheckIn.mutate({ eventId, userId: row.user_id })}
          style={{ minHeight: 48, minWidth: 108, borderRadius: 999 }}
        >
          <RotateCcw size={15} color={UI.ink} strokeWidth={2.2} />
          <Button.Label style={{ fontSize: 12.5 }}>{es ? 'Deshacer' : 'Undo'}</Button.Label>
        </Button>
      ) : (
        <Button
          size="sm"
          variant="primary"
          isDisabled={pending}
          onPress={() => checkIn.mutate({ eventId, userId: row.user_id, method: 'host' })}
          style={{ minHeight: 52, minWidth: 124, borderRadius: 999 }}
        >
          <CheckCircle2 size={16} color={UI.onDark} strokeWidth={2.4} />
          <Button.Label style={{ fontSize: 13.5 }}>{es ? 'Check-in' : 'Check in'}</Button.Label>
        </Button>
      )}
    </View>
  );
}

function WalkInPanel({ eventId, roster }: { eventId: string; roster: RosterRow[] }) {
  const { language } = useI18n();
  const es = language === 'es';
  const { user } = useAuth();
  const { checkIn } = useStaffActions();
  const [term, setTerm] = useState('');
  const search = useMemberSearch(term);
  const onRoster = new Set(roster.map((row) => row.user_id));
  const results = (search.data ?? []).filter(
    (row) => !onRoster.has(row.id) && row.id !== user?.id,
  );

  return (
    <View style={{ gap: 10 }}>
      <SectionHeading title={es ? 'Agregar a alguien que llegó sin reserva' : 'Add a walk-in'} />
      <Panel>
        <TextField>
          <Label>{es ? 'Buscar por nombre' : 'Search by name'}</Label>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Search size={16} color={UI.muted} strokeWidth={2} />
            <Input
              value={term}
              onChangeText={setTerm}
              placeholder={es ? 'Nombre del miembro' : 'Member name'}
              autoCapitalize="none"
              style={{ flex: 1 }}
            />
          </View>
        </TextField>
        {term.trim().length >= 2 && results.length === 0 && !search.isLoading ? (
          <Copy size={12.5} muted>
            {es ? 'Sin coincidencias fuera de la lista.' : 'No matches outside the roster.'}
          </Copy>
        ) : null}
        <View style={{ gap: 8 }}>
          {results.map((row) => (
            <View
              key={row.id}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                paddingVertical: 8,
              }}
            >
              <Copy style={{ flex: 1 }} bold>
                {row.display_name}
              </Copy>
              <Button
                size="sm"
                variant="secondary"
                isDisabled={checkIn.isPending}
                onPress={() =>
                  checkIn.mutate({ eventId, userId: row.id, method: 'walk_in' }, { onSuccess: () => setTerm('') })
                }
                style={{ minHeight: 44, borderRadius: 999 }}
              >
                <UserPlus size={15} color={UI.tealDarker} strokeWidth={2.2} />
                <Button.Label style={{ fontSize: 12.5 }}>
                  {es ? 'Check-in' : 'Check in'}
                </Button.Label>
              </Button>
            </View>
          ))}
        </View>
        {checkIn.error ? (
          <Copy size={12.5} style={{ color: UI.danger }}>
            {meetupErrorLabel(checkIn.error.message, language)}
          </Copy>
        ) : null}
      </Panel>
    </View>
  );
}
