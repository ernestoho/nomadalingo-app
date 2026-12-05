import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { BadgeDollarSign, Handshake, ReceiptText } from 'lucide-react-native';

import { Action, Copy, Panel, SectionHeading, UI } from '@/components/Coastal';
import { Metric, StaffPage, StatusChip } from '@/components/staff/StaffPage';
import { ClubInput, ClubPill } from '@/components/ClubChrome';
import { ConfirmAction } from '@/components/ConfirmAction';
import { StateView } from '@/components/StateView';
import { useI18n } from '@/lib/i18n';
import { useStaffAccess, useStaffCalendar, useStaffVenues, type StaffEvent } from '@/lib/data/staff';
import {
  useCommerceAdmin,
  useStaffCommerceStatus,
  useStaffOffers,
  useStaffPricing,
  useStaffRefund,
  useStaffRefunds,
  useStaffSales,
  type StaffOffer,
  type StaffSale,
} from '@/lib/data/commerce';
import { commerceErrorLabel } from '@/lib/labels';
import { eventDateTime } from '@/lib/time';

const STATE_LABELS: Record<string, [string, string]> = {
  creating: ['Preparando', 'Preparing'],
  approval_pending: ['Pendiente de pago', 'Awaiting payment'],
  capturing: ['Cobrando', 'Capturing'],
  payment_pending: ['Pago en proceso', 'Payment pending'],
  confirmed: ['Confirmada', 'Confirmed'],
  cancelled: ['Cancelada', 'Cancelled'],
  expired: ['Vencida', 'Expired'],
  refund_pending: ['Reembolso pendiente', 'Refund pending'],
  refunded: ['Reembolsada', 'Refunded'],
  review_required: ['En revisión', 'Needs review'],
  requested: ['Solicitado', 'Requested'],
  pending: ['En proceso', 'Pending'],
  completed: ['Completado', 'Completed'],
  failed: ['Falló', 'Failed'],
};

function stateLabel(state: string, es: boolean) {
  const pair = STATE_LABELS[state];
  return pair ? pair[es ? 0 : 1] : state;
}

/**
 * Owner desk for everything that touches money: ticket prices and terms, the
 * partner offers the Club Pass promises, and refunds. Prices lock the moment a
 * checkout exists, offers lock once someone claims them, and every write is
 * audited — this screen can only report what the server decided.
 */
export default function StaffCommerceScreen() {
  const { language } = useI18n();
  const es = language === 'es';
  const access = useStaffAccess();
  const status = useStaffCommerceStatus();
  const calendar = useStaffCalendar();
  const pricing = useStaffPricing();
  const offers = useStaffOffers();
  const sales = useStaffSales();
  const refunds = useStaffRefunds(access.data?.isOwner === true);
  const venues = useStaffVenues();
  const refund = useStaffRefund();
  const admin = useCommerceAdmin();
  const [editing, setEditing] = useState<string | null>(null);
  const [composing, setComposing] = useState(false);
  const [pendingRefund, setPendingRefund] = useState<StaffSale | null>(null);
  const [error, setError] = useState('');

  const isOwner = access.data?.isOwner === true;
  const upcoming = useMemo(
    () =>
      (calendar.data ?? [])
        .filter((event) => !event.cancelled_at && new Date(event.ends_at).getTime() >= Date.now())
        .sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
    [calendar.data],
  );
  const titles = useMemo(
    () => new Map((calendar.data ?? []).map((event) => [event.id, es ? event.title_es : event.title_en])),
    [calendar.data, es],
  );
  const pending = (refunds.data ?? []).filter((row) =>
    ['requested', 'pending', 'review_required'].includes(row.state),
  );
  const loading = status.isLoading || calendar.isLoading || pricing.isLoading || offers.isLoading || sales.isLoading;

  return (
    <StaffPage
      title={es ? 'Pagos y Club Pass' : 'Payments & Club Pass'}
      subtitle={
        es
          ? 'Precios de entradas, beneficios de socios y reembolsos. Los cambios quedan auditados.'
          : 'Ticket prices, member benefits and refunds. Every change is audited.'
      }
      refreshing={status.isRefetching || calendar.isRefetching}
      onRefresh={() => {
        void status.refetch();
        void calendar.refetch();
        void pricing.refetch();
        void offers.refetch();
        void sales.refetch();
        void refunds.refetch();
      }}
    >
      {loading ? (
        <StateView loading message={es ? 'Cargando el estado de pagos…' : 'Loading payment status…'} />
      ) : status.error || calendar.error || pricing.error ? (
        <StateView
          error
          message={commerceErrorLabel((status.error ?? calendar.error ?? pricing.error)?.message ?? '', language)
            ?? (es ? 'No se pudo cargar el área de pagos.' : 'Could not load the payments area.')}
          actionLabel={es ? 'Reintentar' : 'Retry'}
          onAction={() => {
            void status.refetch();
            void calendar.refetch();
            void pricing.refetch();
          }}
        />
      ) : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <Metric
              label={es ? 'Entorno' : 'Environment'}
              value={status.data?.environment === 'live' ? (es ? 'Producción' : 'Live') : 'Sandbox'}
              hint={
                status.data?.environment === 'live'
                  ? es
                    ? 'cobros reales'
                    : 'real charges'
                  : es
                    ? 'dinero de prueba'
                    : 'test money'
              }
              tone={status.data?.environment === 'live' ? 'attention' : 'default'}
            />
            <Metric
              label={es ? 'Compras' : 'Purchases'}
              value={status.data?.purchases_enabled ? (es ? 'Abiertas' : 'Open') : es ? 'Cerradas' : 'Closed'}
              hint={es ? 'interruptor del servidor' : 'server switch'}
              tone={status.data?.purchases_enabled ? 'good' : 'default'}
            />
            <Metric
              label={es ? 'Club Pass' : 'Club Pass'}
              value={status.data?.plan_approved ? (es ? 'Aprobado' : 'Approved') : es ? 'Sin aprobar' : 'Not approved'}
              hint={es ? 'plan de PayPal' : 'PayPal plan'}
              tone={status.data?.plan_approved ? 'good' : 'attention'}
            />
          </View>

          {status.data?.environment === 'live' && status.data?.purchases_enabled ? (
            <Panel>
              <Copy bold style={{ color: UI.danger }}>
                {es
                  ? 'Estás editando precios con cobros reales activos. Un cambio aquí se aplica al siguiente pago.'
                  : 'You are editing prices with real charges active. A change here applies to the next payment.'}
              </Copy>
            </Panel>
          ) : null}

          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Precios de encuentros' : 'Meetup pricing'} />
            {!isOwner ? (
              <Panel>
                <Copy muted size={13}>
                  {es
                    ? 'Solo un dueño puede fijar precios. Puedes consultar la lista, no cambiarla.'
                    : 'Only an owner can set prices. You can read the list, not change it.'}
                </Copy>
              </Panel>
            ) : null}
            {upcoming.length === 0 ? (
              <Panel>
                <Copy muted size={13}>
                  {es ? 'No hay encuentros próximos que cobrar.' : 'No upcoming meetups to price.'}
                </Copy>
              </Panel>
            ) : (
              upcoming.map((event) => {
                const terms = pricing.data?.terms.get(event.id) ?? null;
                const rules = pricing.data?.rules.get(event.id) ?? null;
                return (
                  <View key={event.id} style={{ gap: 10 }}>
                    <View
                      style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 12,
                        padding: 14,
                        borderRadius: 16,
                        backgroundColor: UI.surface,
                        borderWidth: 1,
                        borderColor: UI.border,
                      }}
                    >
                      <View style={{ flex: 1, minWidth: 200, gap: 3 }}>
                        <Copy bold size={15}>
                          {es ? event.title_es : event.title_en}
                        </Copy>
                        <Copy size={12.5} muted>
                          {eventDateTime(new Date(event.starts_at), language)} ·{' '}
                          {event.venue?.name ?? event.location_name}
                        </Copy>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                        {terms ? (
                          <StatusChip label={`US$ ${(terms.amount_minor / 100).toFixed(2)}`} tone="live" />
                        ) : (
                          <StatusChip label={es ? 'Gratis' : 'Free'} tone="draft" />
                        )}
                        {rules?.included ? (
                          <StatusChip label={es ? 'Incluido Club Pass' : 'Club Pass included'} />
                        ) : null}
                      </View>
                      {isOwner ? (
                        <Action
                          compact
                          secondary
                          label={
                            editing === event.id
                              ? es
                                ? 'Cerrar'
                                : 'Close'
                              : es
                                ? 'Editar'
                                : 'Edit'
                          }
                          onPress={() => setEditing(editing === event.id ? null : event.id)}
                        />
                      ) : null}
                    </View>
                    {isOwner && editing === event.id ? (
                      <EventPricingEditor
                        event={event}
                        terms={terms}
                        rules={rules}
                        onClose={() => setEditing(null)}
                        onSaveTerms={(input) => admin.saveEvent.mutate(input, { onSuccess: () => setEditing(null) })}
                        onSaveRules={(input) => admin.saveRules.mutate(input, { onSuccess: () => setEditing(null) })}
                        pending={admin.saveEvent.isPending || admin.saveRules.isPending}
                        error={commerceErrorLabel(
                          (admin.saveEvent.error ?? admin.saveRules.error)?.message ?? '',
                          language,
                        )}
                      />
                    ) : null}
                  </View>
                );
              })
            )}
          </View>

          <View style={{ gap: 12 }}>
            <SectionHeading title={es ? 'Ventas y reembolsos' : 'Sales and refunds'} />
            {error ? (
              <Panel>
                <Copy bold style={{ color: UI.danger }}>
                  {error}
                </Copy>
              </Panel>
            ) : null}
            {pending.length > 0 ? (
              <Panel>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <ReceiptText size={18} color={UI.ink} strokeWidth={2} />
                  <Copy bold size={14}>
                    {es
                      ? `${pending.length} reembolso(s) esperando al proceso automático`
                      : `${pending.length} refund(s) waiting on the automatic worker`}
                  </Copy>
                </View>
                {pending.map((row) => (
                  <Copy key={row.id} size={12.5} muted>
                    {stateLabel(row.state, es)} · US$ {(row.amount_minor / 100).toFixed(2)} · {row.reason}
                  </Copy>
                ))}
              </Panel>
            ) : null}
            {(sales.data ?? []).length === 0 ? (
              <Panel>
                <Copy muted size={13}>
                  {es
                    ? 'Todavía no hay entradas pagadas. Cuando alguien pague, aparece aquí con su estado.'
                    : 'No paid tickets yet. When someone pays, it appears here with its state.'}
                </Copy>
              </Panel>
            ) : (
              <View style={{ gap: 8 }}>
                {(sales.data ?? []).slice(0, 40).map((sale) => (
                  <SaleRow
                    key={sale.id}
                    sale={sale}
                    title={titles.get(sale.event_id) ?? ''}
                    language={language}
                    canRefund={isOwner && sale.state === 'confirmed'}
                    busy={refund.isPending}
                    onRefund={() => setPendingRefund(sale)}
                  />
                ))}
              </View>
            )}
          </View>

          <View style={{ gap: 12 }}>
            <SectionHeading
              title={es ? 'Beneficios de socios' : 'Member benefits'}
              action={isOwner && !composing ? (es ? 'Nuevo beneficio' : 'New benefit') : undefined}
              onPress={isOwner && !composing ? () => setComposing(true) : undefined}
            />
            <Panel>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Handshake size={18} color={UI.ink} strokeWidth={2} />
                <Copy size={13} muted style={{ flex: 1 }}>
                  {es
                    ? 'Un beneficio solo se publica con contacto aprobador, aprobación escrita, beneficio exacto, fechas, lugar y requisitos. Si alguien ya lo reclamó, se crea una versión nueva.'
                    : 'A benefit only publishes with an approving contact, written approval, the exact benefit, dates, place and requirements. Once claimed, changes need a new version.'}
                </Copy>
              </View>
            </Panel>
            {composing ? (
              <OfferComposer
                venues={venues.data ?? []}
                pending={admin.saveOffer.isPending}
                error={commerceErrorLabel(admin.saveOffer.error?.message ?? '', language)}
                onClose={() => setComposing(false)}
                onSave={(details) =>
                  admin.saveOffer.mutate(details, { onSuccess: () => setComposing(false) })
                }
              />
            ) : null}
            {(offers.data ?? []).length === 0 ? (
              <Panel>
                <Copy muted size={13}>
                  {es ? 'No hay beneficios cargados.' : 'No benefits on file.'}
                </Copy>
              </Panel>
            ) : (
              (offers.data ?? [])
                .slice()
                .sort((a, b) => Number(b.published) - Number(a.published))
                .map((row) => (
                  <OfferRow
                    key={row.id}
                    offer={row}
                    venue={venues.data?.find((venue) => venue.id === row.venue_id)?.name ?? ''}
                    language={language}
                  />
                ))
            )}
          </View>

          <ConfirmAction
            open={Boolean(pendingRefund)}
            onClose={() => setPendingRefund(null)}
            pending={refund.isPending}
            title={es ? '¿Reembolsar esta entrada?' : 'Refund this ticket?'}
            message={
              es
                ? 'El lugar se libera de inmediato y la lista de espera avanza. El dinero se devuelve cuando PayPal confirma el reembolso; si falla, queda en revisión.'
                : 'The seat is released immediately and the waitlist moves. Money returns once PayPal confirms the refund; a failure stays under review.'
            }
            confirmLabel={es ? 'Reembolsar' : 'Refund'}
            cancelLabel={es ? 'Cancelar' : 'Cancel'}
            onConfirm={() => {
              if (!pendingRefund) return;
              setError('');
              refund.mutate(
                { checkout: pendingRefund.id, reason: 'owner_refund' },
                {
                  onSuccess: () => setPendingRefund(null),
                  onError: (caught: unknown) =>
                    setError(
                      commerceErrorLabel(caught instanceof Error ? caught.message : '', language) ??
                        (es ? 'No se pudo pedir el reembolso.' : 'Could not request the refund.'),
                    ),
                },
              );
            }}
          />
        </>
      )}
    </StaffPage>
  );
}

function SaleRow({
  sale,
  title,
  language,
  canRefund,
  busy,
  onRefund,
}: {
  sale: StaffSale;
  title: string;
  language: 'es' | 'en';
  canRefund: boolean;
  busy: boolean;
  onRefund: () => void;
}) {
  const es = language === 'es';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 12,
        padding: 14,
        borderRadius: 16,
        backgroundColor: UI.surface,
        borderWidth: 1,
        borderColor: UI.border,
      }}
    >
      <View style={{ flex: 1, minWidth: 200, gap: 3 }}>
        <Copy bold size={14}>
          {sale.profile?.display_name ?? (es ? 'Miembro' : 'Member')} · {title}
        </Copy>
        <Copy size={12} muted>
          US$ {(sale.amount_minor / 100).toFixed(2)} · {stateLabel(sale.state, es)}
          {sale.refunded_minor > 0 ? ` · ${es ? 'devuelto' : 'refunded'} US$ ${(sale.refunded_minor / 100).toFixed(2)}` : ''}
        </Copy>
      </View>
      {canRefund ? (
        <Action
          compact
          secondary
          icon={BadgeDollarSign}
          disabled={busy}
          label={es ? 'Reembolsar' : 'Refund'}
          onPress={onRefund}
        />
      ) : null}
    </View>
  );
}

function OfferRow({
  offer,
  venue,
  language,
}: {
  offer: StaffOffer;
  venue: string;
  language: 'es' | 'en';
}) {
  const es = language === 'es';
  const expired = offer.valid_until ? new Date(offer.valid_until).getTime() < Date.now() : false;
  return (
    <Panel>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Copy bold size={15} style={{ flexShrink: 1 }}>
          {es ? offer.benefit_es : offer.benefit_en}
        </Copy>
        <StatusChip
          label={offer.published ? (es ? 'Publicado' : 'Published') : es ? 'Borrador' : 'Draft'}
          tone={offer.published ? 'live' : 'draft'}
        />
        {expired ? <StatusChip label={es ? 'Vencido' : 'Expired'} tone="danger" /> : null}
      </View>
      <Copy size={12.5} muted>
        {venue} · {offer.location}
      </Copy>
      <Copy size={12.5} muted>
        {es ? offer.requirements_es : offer.requirements_en}
      </Copy>
      <Copy size={11.5} muted>
        {es ? 'Contacto aprobador: ' : 'Approving contact: '}
        {offer.approving_contact || '—'} · {offer.written_approval || '—'}
      </Copy>
      <Copy size={11.5} muted>
        {offer.valid_from ? eventDateTime(new Date(offer.valid_from), language) : '—'} →{' '}
        {offer.valid_until ? eventDateTime(new Date(offer.valid_until), language) : '—'} ·{' '}
        {es ? 'límite' : 'limit'} {offer.limit_per_period}
      </Copy>
    </Panel>
  );
}

/** `YYYY-MM-DD HH:MM` in the device's own timezone, the only clock staff read. */
const pad2 = (value: number) => String(value).padStart(2, '0');
function localInput(iso: string | null) {
  if (!iso) return '';
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}
function parseLocal(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed.replace(' ', 'T'));
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function EventPricingEditor({
  event,
  terms,
  rules,
  pending,
  error,
  onClose,
  onSaveTerms,
  onSaveRules,
}: {
  event: StaffEvent;
  terms: { amount_minor: number; cancellation_es: string; cancellation_en: string; refund_cutoff_hours: number } | null;
  rules: { included: boolean; public_booking_opens_at: string | null } | null;
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSaveTerms: (input: {
    eventId: string;
    amountMinor: number;
    cancellationEs: string;
    cancellationEn: string;
    refundCutoffHours: number;
    approved: boolean;
  }) => void;
  onSaveRules: (input: {
    eventId: string;
    included: boolean;
    publicBookingOpensAt: string | null;
    approved: boolean;
  }) => void;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const [amount, setAmount] = useState(terms ? (terms.amount_minor / 100).toFixed(2) : '');
  const [cancelEs, setCancelEs] = useState(terms?.cancellation_es ?? '');
  const [cancelEn, setCancelEn] = useState(terms?.cancellation_en ?? '');
  const [cutoff, setCutoff] = useState(String(terms?.refund_cutoff_hours ?? 24));
  const [included, setIncluded] = useState(rules?.included ?? false);
  const [opensAt, setOpensAt] = useState(localInput(rules?.public_booking_opens_at ?? null));
  const [localError, setLocalError] = useState('');

  const amountMinor = Math.round(Number(amount.replace(',', '.')) * 100);
  const saveTerms = () => {
    if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      setLocalError(es ? 'Escribe un precio en dólares mayor que cero.' : 'Enter a price in dollars above zero.');
      return;
    }
    if (!cancelEs.trim() || !cancelEn.trim()) {
      setLocalError(es ? 'La política de cancelación va en los dos idiomas.' : 'The cancellation policy needs both languages.');
      return;
    }
    const hours = Number(cutoff);
    if (!Number.isInteger(hours) || hours < 0) {
      setLocalError(es ? 'El plazo de reembolso va en horas enteras.' : 'The refund window is whole hours.');
      return;
    }
    setLocalError('');
    onSaveTerms({
      eventId: event.id,
      amountMinor,
      cancellationEs: cancelEs.trim(),
      cancellationEn: cancelEn.trim(),
      refundCutoffHours: hours,
      approved: true,
    });
  };
  const saveRules = () => {
    const parsed = parseLocal(opensAt);
    if (opensAt.trim() && !parsed) {
      setLocalError(es ? 'La fecha de apertura no se entiende. Usa 2026-12-05 09:00.' : 'That opening date is not readable. Use 2026-12-05 09:00.');
      return;
    }
    setLocalError('');
    onSaveRules({ eventId: event.id, included, publicBookingOpensAt: parsed, approved: true });
  };

  return (
    <Panel>
      <Copy bold size={14}>
        {es ? 'Precio y condiciones' : 'Price and terms'}
      </Copy>
      <ClubInput value={amount} onChangeText={setAmount} placeholder={es ? 'Precio en USD, ej. 10.00' : 'Price in USD, e.g. 10.00'} />
      <ClubInput value={cancelEs} onChangeText={setCancelEs} placeholder={es ? 'Política de cancelación (ES)' : 'Cancellation policy (ES)'} />
      <ClubInput value={cancelEn} onChangeText={setCancelEn} placeholder={es ? 'Política de cancelación (EN)' : 'Cancellation policy (EN)'} />
      <ClubInput value={cutoff} onChangeText={setCutoff} placeholder={es ? 'Horas antes del inicio para reembolso' : 'Hours before start for a refund'} />
      <Action compact label={es ? 'Guardar precio' : 'Save price'} disabled={pending} onPress={saveTerms} />

      <Copy bold size={14} style={{ marginTop: 6 }}>
        {es ? 'Club Pass' : 'Club Pass'}
      </Copy>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <ClubPill
          label={es ? 'Incluido' : 'Included'}
          selected={included}
          onPress={() => setIncluded(true)}
        />
        <ClubPill
          label={es ? 'No incluido' : 'Not included'}
          selected={!included}
          onPress={() => setIncluded(false)}
        />
      </View>
      <ClubInput
        value={opensAt}
        onChangeText={setOpensAt}
        placeholder={es ? 'Reserva pública abre: 2026-12-05 09:00' : 'Public booking opens: 2026-12-05 09:00'}
      />
      <Action compact label={es ? 'Guardar reglas' : 'Save rules'} disabled={pending} onPress={saveRules} />
      {localError || error ? (
        <Copy bold size={13} style={{ color: UI.danger }}>
          {localError || error}
        </Copy>
      ) : null}
      <Action compact ghost label={es ? 'Cerrar' : 'Close'} onPress={onClose} />
    </Panel>
  );
}

function OfferComposer({
  venues,
  pending,
  error,
  onClose,
  onSave,
}: {
  venues: { id: string; name: string }[];
  pending: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (details: { id: string | null } & Record<string, unknown>) => void;
}) {
  const { language } = useI18n();
  const es = language === 'es';
  const [venueId, setVenueId] = useState(venues[0]?.id ?? '');
  const [contact, setContact] = useState('');
  const [approval, setApproval] = useState('');
  const [benefitEs, setBenefitEs] = useState('');
  const [benefitEn, setBenefitEn] = useState('');
  const [requirementsEs, setRequirementsEs] = useState('');
  const [requirementsEn, setRequirementsEn] = useState('');
  const [location, setLocation] = useState('');
  const [from, setFrom] = useState(localInput(new Date().toISOString()));
  const [until, setUntil] = useState('');
  const [limit, setLimit] = useState('1');
  const [published, setPublished] = useState(false);
  const [localError, setLocalError] = useState('');

  const submit = () => {
    const validFrom = parseLocal(from);
    const validUntil = parseLocal(until);
    if (!venueId) return setLocalError(es ? 'Elige el local.' : 'Pick the venue.');
    if (!contact.trim() || !approval.trim()) {
      return setLocalError(
        es ? 'Falta el contacto que aprobó y la aprobación escrita.' : 'The approving contact and written approval are missing.',
      );
    }
    if (!benefitEs.trim() || !benefitEn.trim() || !requirementsEs.trim() || !requirementsEn.trim() || !location.trim()) {
      return setLocalError(
        es ? 'El beneficio, los requisitos y el lugar van completos y en dos idiomas.' : 'Benefit, requirements and place must be complete in both languages.',
      );
    }
    if (!validFrom || !validUntil || new Date(validUntil).getTime() <= new Date(validFrom).getTime()) {
      return setLocalError(es ? 'Las fechas no son válidas o el fin no es posterior.' : 'Dates are invalid or the end is not after the start.');
    }
    const perPeriod = Number(limit);
    if (!Number.isInteger(perPeriod) || perPeriod < 1) {
      return setLocalError(es ? 'El límite por período es un entero de 1 o más.' : 'The per-period limit is a whole number, 1 or more.');
    }
    setLocalError('');
    onSave({
      id: null,
      venue_id: venueId,
      approving_contact: contact.trim(),
      written_approval: approval.trim(),
      benefit_es: benefitEs.trim(),
      benefit_en: benefitEn.trim(),
      requirements_es: requirementsEs.trim(),
      requirements_en: requirementsEn.trim(),
      location: location.trim(),
      valid_from: validFrom,
      valid_until: validUntil,
      limit_per_period: perPeriod,
      published,
    });
  };

  return (
    <Panel>
      <Copy bold size={15}>
        {es ? 'Nuevo beneficio de socio' : 'New member benefit'}
      </Copy>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {venues.map((venue) => (
          <ClubPill
            key={venue.id}
            label={venue.name}
            selected={venueId === venue.id}
            onPress={() => setVenueId(venue.id)}
          />
        ))}
      </View>
      <ClubInput value={contact} onChangeText={setContact} placeholder={es ? 'Contacto que aprobó (nombre y cargo)' : 'Approving contact (name and role)'} />
      <ClubInput value={approval} onChangeText={setApproval} placeholder={es ? 'Aprobación escrita (correo, fecha)' : 'Written approval (email, date)'} />
      <ClubInput value={benefitEs} onChangeText={setBenefitEs} placeholder={es ? 'Beneficio exacto (ES)' : 'Exact benefit (ES)'} />
      <ClubInput value={benefitEn} onChangeText={setBenefitEn} placeholder={es ? 'Beneficio exacto (EN)' : 'Exact benefit (EN)'} />
      <ClubInput value={requirementsEs} onChangeText={setRequirementsEs} placeholder={es ? 'Requisitos (ES)' : 'Requirements (ES)'} />
      <ClubInput value={requirementsEn} onChangeText={setRequirementsEn} placeholder={es ? 'Requisitos (EN)' : 'Requirements (EN)'} />
      <ClubInput value={location} onChangeText={setLocation} placeholder={es ? 'Lugar exacto de canje' : 'Exact redemption place'} />
      <ClubInput value={from} onChangeText={setFrom} placeholder={es ? 'Válido desde: 2026-12-05 09:00' : 'Valid from: 2026-12-05 09:00'} />
      <ClubInput value={until} onChangeText={setUntil} placeholder={es ? 'Válido hasta: 2027-01-05 09:00' : 'Valid until: 2027-01-05 09:00'} />
      <ClubInput value={limit} onChangeText={setLimit} placeholder={es ? 'Canjes por período' : 'Redemptions per period'} />
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <ClubPill label={es ? 'Publicado' : 'Published'} selected={published} onPress={() => setPublished(true)} />
        <ClubPill label={es ? 'Borrador' : 'Draft'} selected={!published} onPress={() => setPublished(false)} />
      </View>
      <Action compact label={es ? 'Guardar beneficio' : 'Save benefit'} disabled={pending} onPress={submit} />
      {localError || error ? (
        <Copy bold size={13} style={{ color: UI.danger }}>
          {localError || error}
        </Copy>
      ) : null}
      <Action compact ghost label={es ? 'Descartar' : 'Discard'} onPress={onClose} />
    </Panel>
  );
}
