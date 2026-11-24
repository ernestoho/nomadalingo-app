import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Info, Megaphone, Send } from 'lucide-react-native';
import { Input, Label, TextField } from 'heroui-native';

import { Action, Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { StateView } from '@/components/StateView';
import {
  useEventSummaries,
  useStaffActions,
  useStaffCalendar,
  useStaffOutbox,
  type StaffOutboxRow,
} from '@/lib/data/staff';
import type { Json } from '@/lib/database.types';
import { useI18n } from '@/lib/i18n';
import { meetupErrorLabel, notificationKindLabel } from '@/lib/labels';
import { eventDateTime, eventDay, eventMonth, eventWallClock } from '@/lib/time';

/**
 * What members received, and the one message staff write by hand.
 *
 * The audience is not a choice: an announcement goes to the event's
 * reservations and its waitlist, in each person's own interface language, and
 * the server counts what it wrote. The queue is shown as it is — a message
 * stays "por enviar" until the delivery worker picks it up, and this screen
 * says so instead of implying it arrived.
 */
/** "26 nov" in Spanish, "Nov 26" in English — a short date, in that order. */
function dayMonth(iso: string, language: 'es' | 'en') {
  const date = new Date(iso);
  const day = eventDay(date, language);
  const month = eventMonth(date, language);
  return language === 'es' ? `${day} ${month}` : `${month} ${day}`;
}

export default function StaffCommunicationsScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const calendar = useStaffCalendar();
  const outbox = useStaffOutbox();
  const { announce } = useStaffActions();

  const [chosen, setChosen] = useState<string | null>(null);
  const [titleEs, setTitleEs] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [bodyEs, setBodyEs] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [sentTo, setSentTo] = useState<number | null>(null);

  // Only meetups still ahead of us can be announced to; a past meetup's
  // audience is best reached through next week's date.
  const upcoming = useMemo(() => {
    const today = eventWallClock(new Date().toISOString()).date;
    return (calendar.data ?? [])
      .filter((event) => event.published && !event.cancelled_at)
      .filter((event) => eventWallClock(event.starts_at).date >= today)
      .slice(0, 8);
  }, [calendar.data]);

  const selectedId = chosen ?? upcoming[0]?.id ?? null;
  const selected = upcoming.find((event) => event.id === selectedId) ?? null;
  const summaries = useEventSummaries(upcoming.map((event) => event.id));
  const audience = selected ? summaries.data?.get(selected.id) : undefined;
  const audienceCount = (audience?.confirmed ?? 0) + (audience?.waitlisted ?? 0);

  const ready =
    Boolean(selected) &&
    (titleEs.trim() !== '' || titleEn.trim() !== '') &&
    (bodyEs.trim() !== '' || bodyEn.trim() !== '');

  const rows = outbox.data ?? [];

  return (
    <StaffPage
      title={es ? 'Comunicaciones' : 'Communications'}
      subtitle={
        es
          ? 'Un anuncio llega a quienes reservaron o esperan un lugar, cada uno en su idioma. Aquí también ves todo lo que el sistema ya les envió.'
          : 'An announcement reaches the people who reserved or are waiting, each in their own language. You also see everything the system already sent them.'
      }
      refreshing={outbox.isRefetching}
      onRefresh={() => void outbox.refetch()}
    >
      <Panel>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Megaphone size={18} color={UI.tealDarker} strokeWidth={2} />
          <SectionHeading title={es ? 'Anunciar a un encuentro' : 'Announce to a meetup'} />
        </View>

        {upcoming.length === 0 ? (
          <Copy size={13.5} muted>
            {es
              ? 'No hay encuentros publicados por delante. Publica una fecha y podrás anunciarle a quienes reserven.'
              : 'No published meetups ahead. Publish a date and you can announce to whoever reserves.'}
          </Copy>
        ) : (
          <>
            <Copy size={12.5} muted bold style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>
              {es ? 'Encuentro' : 'Meetup'}
            </Copy>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {upcoming.map((event) => {
                const isActive = event.id === selectedId;
                const summary = summaries.data?.get(event.id);
                const seats = `${event.rsvp_count}/${event.capacity}`;
                const waiting = summary?.waitlisted ?? 0;
                return (
                  <Pressable
                    key={event.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: isActive }}
                    accessibilityLabel={`${es ? event.title_es : event.title_en} · ${seats}`}
                    onPress={() => {
                      setChosen(event.id);
                      setSentTo(null);
                    }}
                    style={{
                      paddingHorizontal: 14,
                      paddingVertical: 10,
                      borderRadius: 16,
                      gap: 2,
                      backgroundColor: isActive ? UI.tealLight : UI.surface,
                      borderWidth: 1,
                      borderColor: isActive ? UI.teal : UI.border,
                    }}
                  >
                    <Copy size={13} bold={isActive} style={{ color: isActive ? UI.tealDarker : UI.ink }}>
                      {es ? event.title_es : event.title_en}
                    </Copy>
                    <Copy size={11.5} muted>
                      {`${dayMonth(event.starts_at, language)} · ${seats}`}
                      {waiting > 0 ? ` · ${waiting} ${es ? 'esperan' : 'waiting'}` : ''}
                    </Copy>
                  </Pressable>
                );
              })}
            </View>

            <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 240, gap: 10 }}>
                <Copy size={12.5} muted bold style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>
                  {es ? 'Español' : 'Spanish'}
                </Copy>
                <TextField>
                  <Label>{es ? 'Título (español)' : 'Subject (Spanish)'}</Label>
                  <Input
                    value={titleEs}
                    onChangeText={(value) => {
                      setTitleEs(value);
                      setSentTo(null);
                    }}
                    placeholder={`${es ? 'Ej.' : 'e.g.'} Nos mudamos a la terraza`}
                  />
                </TextField>
                <TextField>
                  <Label>{es ? 'Mensaje (español)' : 'Message (Spanish)'}</Label>
                  <Input
                    multiline
                    value={bodyEs}
                    onChangeText={(value) => {
                      setBodyEs(value);
                      setSentTo(null);
                    }}
                    placeholder={`${es ? 'Ej.' : 'e.g.'} Nos vemos en la terraza del mismo lugar, a la misma hora.`}
                    style={{ minHeight: 104, textAlignVertical: 'top', paddingTop: 10 }}
                  />
                </TextField>
              </View>
              <View style={{ flex: 1, minWidth: 240, gap: 10 }}>
                <Copy size={12.5} muted bold style={{ letterSpacing: 0.4, textTransform: 'uppercase' }}>
                  {es ? 'Inglés' : 'English'}
                </Copy>
                <TextField>
                  <Label>{es ? 'Título (inglés)' : 'Subject (English)'}</Label>
                  <Input
                    value={titleEn}
                    onChangeText={(value) => {
                      setTitleEn(value);
                      setSentTo(null);
                    }}
                    placeholder="e.g. We are moving to the terrace"
                  />
                </TextField>
                <TextField>
                  <Label>{es ? 'Mensaje (inglés)' : 'Message (English)'}</Label>
                  <Input
                    multiline
                    value={bodyEn}
                    onChangeText={(value) => {
                      setBodyEn(value);
                      setSentTo(null);
                    }}
                    placeholder="e.g. We meet on the terrace of the same venue, same time."
                    style={{ minHeight: 104, textAlignVertical: 'top', paddingTop: 10 }}
                  />
                </TextField>
              </View>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <Copy size={13} muted style={{ flex: 1, minWidth: 220 }}>
                {selected
                  ? audienceCount === 0
                    ? es
                      ? `Nadie ha reservado todavía para el ${dayMonth(
                          selected.starts_at,
                          language,
                        )}: no habría destinatarios.`
                      : `Nobody has reserved yet for ${dayMonth(
                          selected.starts_at,
                          language,
                        )}: there is no audience.`
                    : es
                      ? `Se envía a ${audienceCount} ${
                          audienceCount === 1 ? 'persona' : 'personas'
                        } (reservas y lista de espera) del ${dayMonth(
                          selected.starts_at,
                          language,
                        )}.`
                      : `Goes to ${audienceCount} ${
                          audienceCount === 1 ? 'person' : 'people'
                        } (reservations and waitlist) on ${dayMonth(
                          selected.starts_at,
                          language,
                        )}.`
                  : es
                    ? 'Elige un encuentro.'
                    : 'Choose a meetup.'}
              </Copy>
              <Action
                compact
                icon={Send}
                label={es ? 'Enviar anuncio' : 'Send announcement'}
                disabled={!ready || announce.isPending}
                onPress={() => {
                  if (!selected || !ready) return;
                  announce.mutate(
                    {
                      eventId: selected.id,
                      titleEs: titleEs.trim(),
                      titleEn: titleEn.trim(),
                      bodyEs: bodyEs.trim(),
                      bodyEn: bodyEn.trim(),
                    },
                    {
                      onSuccess: (count) => {
                        setSentTo(count ?? 0);
                        setTitleEs('');
                        setTitleEn('');
                        setBodyEs('');
                        setBodyEn('');
                      },
                    },
                  );
                }}
              />
            </View>

            {sentTo !== null ? (
              <Copy size={13} bold style={{ color: UI.tealDarker }}>
                {sentTo === 0
                  ? es
                    ? 'Nadie ha reservado todavía, así que no se envió nada.'
                    : 'Nobody has reserved yet, so nothing was sent.'
                  : es
                    ? `En cola para ${sentTo} ${sentTo === 1 ? 'persona' : 'personas'}. Aparece abajo.`
                    : `Queued for ${sentTo} ${sentTo === 1 ? 'person' : 'people'}. It appears below.`}
              </Copy>
            ) : null}

            {announce.error ? (
              <Copy size={13} style={{ color: UI.danger }}>
                {meetupErrorLabel(announce.error.message, language)}
              </Copy>
            ) : null}
          </>
        )}

        <View
          style={{
            flexDirection: 'row',
            gap: 10,
            borderTopWidth: 1,
            borderTopColor: UI.border,
            paddingTop: 12,
          }}
        >
          <Info size={15} color={UI.muted} strokeWidth={2} style={{ marginTop: 2 }} />
          <Copy size={12} muted style={{ flex: 1 }}>
            {es
              ? 'Un mensaje queda en cola hasta que el servicio de envío lo recoge. Esta pantalla muestra ese estado real, no si alguien lo leyó.'
              : 'A message waits in the queue until the delivery service collects it. This screen shows that real state, not whether someone read it.'}
          </Copy>
        </View>
      </Panel>

      <View style={{ gap: 12 }}>
        <SectionHeading title={es ? 'Enviado' : 'Sent'} />
        {outbox.isLoading ? (
          <StateView loading message={es ? 'Leyendo la cola…' : 'Reading the queue…'} />
        ) : outbox.error ? (
          <StateView
            error
            message={meetupErrorLabel(outbox.error.message, language)}
            actionLabel={es ? 'Reintentar' : 'Retry'}
            onAction={() => void outbox.refetch()}
          />
        ) : rows.length === 0 ? (
          <StateView
            icon={Send}
            message={
              es
                ? 'Todavía no salió nada. Cuando alguien reserve, aquí verás el mensaje que recibió.'
                : 'Nothing has gone out yet. Once someone reserves, the message they received shows up here.'
            }
          />
        ) : (
          <View style={{ gap: 10 }}>
            {rows.slice(0, 30).map((row) => (
              <OutboxRow key={row.id} row={row} language={language} />
            ))}
          </View>
        )}
      </View>
    </StaffPage>
  );
}

/** A string field out of a `jsonb` payload, or undefined if it is not one. */
function pick(payload: Json, key: string): string | undefined {
  if (payload === null || typeof payload !== 'object' || Array.isArray(payload)) return undefined;
  const value = (payload as Record<string, Json | undefined>)[key];
  return typeof value === 'string' ? value : undefined;
}

function OutboxRow({ row, language }: { row: StaffOutboxRow; language: 'es' | 'en' }) {
  const es = language === 'es';
  const eventTitle = (es ? row.event_title_es : row.event_title_en) ?? '—';
  const isAnnouncement = row.kind === 'event_announcement';
  const title = isAnnouncement
    ? (pick(row.payload, es ? 'title_es' : 'title_en') ??
      pick(row.payload, 'title_es') ??
      pick(row.payload, 'title_en'))
    : null;
  const body = isAnnouncement
    ? (pick(row.payload, es ? 'body_es' : 'body_en') ??
      pick(row.payload, 'body_es') ??
      pick(row.payload, 'body_en'))
    : null;

  return (
    <View
      style={{
        flexDirection: 'row',
        gap: 14,
        padding: 16,
        borderRadius: 22,
        backgroundColor: UI.surface,
        borderWidth: 1,
        borderColor: UI.border,
      }}
    >
      <View style={{ flex: 1, gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Copy bold lines={2} style={{ flexShrink: 1 }}>
            {title || notificationKindLabel(row.kind, language)}
          </Copy>
          {/* An announcement has its own subject, so the kind is worth a chip;
              every other row is already named after its kind. */}
          {isAnnouncement ? (
            <StatusChip label={notificationKindLabel(row.kind, language)} tone="neutral" />
          ) : null}
          {row.failed > 0 ? (
            <StatusChip
              label={es ? `${row.failed} falló` : `${row.failed} failed`}
              tone="danger"
            />
          ) : row.pending > 0 ? (
            <StatusChip label={es ? 'Por enviar' : 'Queued'} tone="draft" />
          ) : null}
        </View>
        {body ? (
          <Copy size={13} muted lines={2}>
            {body}
          </Copy>
        ) : null}
        <Copy size={12} muted>
          {`${eventTitle} · ${
            row.recipient_name
              ? row.recipient_name
              : es
                ? `${row.recipients} ${row.recipients === 1 ? 'persona' : 'personas'}`
                : `${row.recipients} ${row.recipients === 1 ? 'person' : 'people'}`
          } · ${eventDateTime(new Date(row.created_at), language)}`}
        </Copy>
      </View>
    </View>
  );
}
