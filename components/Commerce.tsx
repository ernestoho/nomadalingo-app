import { useEffect, useRef, useState } from 'react';
import { Platform, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { z } from 'zod';
import { ClubBody, ClubButton, ClubNote, ClubPanel, ClubTitle } from '@/components/ClubChrome';
import { ConfirmAction } from '@/components/ConfirmAction';
import { useI18n } from '@/lib/i18n';
import { useAuth } from '@/lib/auth';
import { commerceErrorLabel } from '@/lib/labels';
import { authHref } from '@/lib/navigation';
import { commerceEnabled, commerceRpc, isCommerceWebsite, openApproval, openCommerceWebsite, useClubOffers, useClubPass, useCommerceRefresh,
  useEventCommerce, useMyPayments, usePaymentMutation, type Checkout } from '@/lib/data/commerce';

/** Provider, auth and mapped refusal messages pass through unmapped honestly. */
export function errorText(message: string | null | undefined, language: 'es' | 'en') {
  if (!message) return undefined;
  return commerceErrorLabel(message, language) ?? message;
}

export function paymentLabel(state: string, es: boolean) {
  const labels: Record<string, [string, string]> = {
    creating: ['Preparando pago', 'Preparing checkout'], approval_pending: ['Pendiente de pago', 'Awaiting payment'],
    capturing: ['Verificando pago', 'Verifying payment'], payment_pending: ['Pago pendiente', 'Payment pending'],
    confirmed: ['Confirmado', 'Confirmed'], cancelled: ['Cancelado', 'Cancelled'], expired: ['Plazo vencido', 'Expired'],
    refund_pending: ['Reembolso en proceso', 'Refund pending'], refunded: ['Reembolsado', 'Refunded'],
    review_required: ['Pago en revisión', 'Payment under review'],
  };
  return labels[state]?.[es ? 0 : 1] ?? (es ? 'Verificando estado' : 'Checking status');
}
function SandboxNotice() {
  const { language } = useI18n();
  if (!isCommerceWebsite) return null;
  return <ClubPanel><ClubBody bold>{language === 'es'
    ? 'Pruebas de PayPal Sandbox: usa una cuenta de comprador sandbox. No se cobra dinero real ni se emiten entradas válidas para asistir.'
    : 'PayPal Sandbox testing: use a sandbox buyer account. No real money is charged and no valid admission tickets are issued.'}</ClubBody></ClubPanel>;
}
export function PaymentCard({ checkout }: { checkout: Checkout }) {
  const { language } = useI18n(); const es = language === 'es';
  const mutation = usePaymentMutation(); const [refund, setRefund] = useState(false); const [browserError, setBrowserError] = useState('');
  return <ClubPanel>
    <SandboxNotice />
    <ClubBody bold>{paymentLabel(checkout.state, es)} · {checkout.currency} {(checkout.amount_minor / 100).toFixed(2)}</ClubBody>
    <ClubBody size={13}>{es ? checkout.terms_es : checkout.terms_en}</ClubBody>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      <ClubButton quiet label={es ? 'Ver encuentro' : 'View event'} onPress={() => router.push(`/event/${checkout.event_id}`)} />
      {!isCommerceWebsite ? <ClubButton quiet label={es ? 'Gestionar entrada en la web' : 'Manage ticket on website'}
        onPress={() => { void openCommerceWebsite(`/event/${checkout.event_id}`).catch(() => setBrowserError(es ? 'No se pudo abrir el sitio web.' : 'Could not open the website.')); }} /> : null}
      {isCommerceWebsite && checkout.state === 'approval_pending' && checkout.approval_url ? <ClubButton label={es ? 'Continuar con PayPal' : 'Continue with PayPal'}
        onPress={() => { void openApproval(checkout.approval_url!).catch(() => undefined); }} /> : null}
      {isCommerceWebsite && ['approval_pending', 'capturing', 'payment_pending'].includes(checkout.state) ? <ClubButton quiet disabled={mutation.isPending}
        label={es ? 'Comprobar pago' : 'Check payment'} onPress={() => mutation.mutate({ service: 'paypal-checkout', body: { action: 'capture', reference: checkout.id } })} /> : null}
      {isCommerceWebsite && checkout.state === 'confirmed' ? <ClubButton quiet label={es ? 'Cancelar y solicitar reembolso' : 'Cancel and request refund'} onPress={() => setRefund(true)} /> : null}
    </View>
    {mutation.error ? <ClubNote tone="error">{errorText(mutation.error.message, language)}</ClubNote> : null}
    {browserError ? <ClubNote tone="error">{browserError}</ClubNote> : null}
    <ConfirmAction open={refund} onClose={() => setRefund(false)} pending={mutation.isPending}
      title={es ? '¿Cancelar la entrada?' : 'Cancel this ticket?'} message={es ? checkout.terms_es : checkout.terms_en}
      confirmLabel={es ? 'Solicitar reembolso' : 'Request refund'} cancelLabel={es ? 'Conservar entrada' : 'Keep ticket'}
      onConfirm={() => { mutation.mutate({ service: 'paypal-checkout', body: { action: 'refund', reference: checkout.id } }, { onSuccess: () => setRefund(false) }); }} />
  </ClubPanel>;
}
export function EventCommerce({ eventId, full, closed }: { eventId: string; full: boolean; closed: boolean }) {
  const { language } = useI18n(); const es = language === 'es';
  const event = useEventCommerce(eventId); const payments = useMyPayments(); const pass = useClubPass();
  const mutation = usePaymentMutation(); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  useCommerceRefresh();
  if (event.isLoading) return <ClubBody muted>{es ? 'Comprobando opciones de reserva…' : 'Checking booking options…'}</ClubBody>;
  if (event.error) return <ClubNote tone="error">{es ? 'No se pudieron comprobar las opciones de reserva.' : 'Could not check booking options.'}</ClubNote>;
  const terms = event.data?.terms; const included = event.data?.rule?.included;
  const existing = payments.data?.find((c) => c.event_id === eventId && !['cancelled', 'expired', 'refunded'].includes(c.state));
  const rpc = async (name: string) => {
    setError(''); setBusy(true);
    try { await commerceRpc(name, { target_event_id: eventId }, z.unknown()); await payments.refetch(); await pass.refetch(); }
    catch (e) { setError(errorText(e instanceof Error ? e.message : null, language) ?? (es ? 'No se pudo reservar.' : 'Could not reserve.')); }
    finally { setBusy(false); }
  };
  if (existing) return <PaymentCard checkout={existing} />;
  if (!terms && !included) return null;
  return <ClubPanel>
    <SandboxNotice />
    {terms ? <><ClubBody bold size={20}>{terms.currency} {(terms.amount_minor / 100).toFixed(2)}</ClubBody>
      <ClubBody size={13}>{es ? terms.cancellation_es : terms.cancellation_en}</ClubBody></> : null}
    {included ? <ClubBody bold>{es ? 'Incluido con Club Pass' : 'Included with Club Pass'}</ClubBody> : null}
    {included && pass.data?.period && !closed ? <ClubButton quiet disabled={busy} label={es ? 'Usar mi intercambio del mes' : 'Use my monthly exchange'}
      onPress={() => void rpc('reserve_club_exchange')} /> : null}
    {terms && !closed && !isCommerceWebsite ? <>
      <ClubBody>{es ? 'Compra tu entrada en nuestro sitio web. Inicia sesión allí con la misma cuenta; al volver actualizaremos tu reserva.' : 'Buy your ticket on our website. Sign in there with the same account; we refresh your booking when you return.'}</ClubBody>
      <ClubButton label={es ? 'Ver entradas en la web' : 'View tickets on website'} onPress={() => { void openCommerceWebsite(`/event/${eventId}`).catch(() => setError(es ? 'No se pudo abrir el sitio web.' : 'Could not open the website.')); }} />
    </> : null}
    {terms && !closed && isCommerceWebsite && !commerceEnabled ? <ClubBody>{es ? 'La venta de entradas aún no está habilitada.' : 'Ticket checkout is not enabled yet.'}</ClubBody> : null}
    {terms && !closed && isCommerceWebsite && commerceEnabled ? <ClubButton disabled={mutation.isPending || busy} label={full ? (es ? 'Unirme a la lista de espera' : 'Join waitlist') : (es ? 'Pagar con PayPal' : 'Pay with PayPal')}
      onPress={() => {
        if (full) { void rpc('join_paid_waitlist'); return; }
        setError('');
        mutation.mutate({ service: 'paypal-checkout', body: { action: 'create', eventId } }, {
          onSuccess: (result) => { if (result.approvalUrl) void openApproval(result.approvalUrl).catch(() => setError(es ? 'No se pudo abrir PayPal.' : 'Could not open PayPal.')); },
        });
      }} /> : null}
    {error || mutation.error ? <ClubNote tone="error">{errorText(error ?? mutation.error?.message, language)}</ClubNote> : null}
  </ClubPanel>;
}
export function PaymentHistory() {
  const payments = useMyPayments(); const { language } = useI18n(); useCommerceRefresh();
  return <View style={{ gap: 12 }}>
    <ClubTitle>{language === 'es' ? 'Entradas y pagos' : 'Tickets and payments'}</ClubTitle>
    {!payments.isLoading && !payments.error && !payments.data?.length ? <ClubBody muted>{language === 'es' ? 'Aún no tienes entradas de pago.' : 'No paid tickets yet.'}</ClubBody> : null}
    {payments.isLoading ? <ClubBody>{language === 'es' ? 'Cargando pagos…' : 'Loading payments…'}</ClubBody> : null}
    {payments.error ? <ClubNote tone="error">{errorText(payments.error.message, language)}</ClubNote> : null}
    {payments.data?.map((item) => <PaymentCard key={item.id} checkout={item} />)}
  </View>;
}
export function ClubPassContent() {
  const { user } = useAuth(); const { language } = useI18n(); const es = language === 'es';
  const pass = useClubPass(); const offers = useClubOffers(); const mutation = usePaymentMutation();
  const [code, setCode] = useState(''); const [error, setError] = useState('');
  // PayPal returns here with the membership reference. Arriving on this page
  // says only that the buyer came back; the server captures and verifies the
  // order and amount before any access is granted.
  const { reference } = useLocalSearchParams<{ reference?: string }>();
  const returned = z.string().uuid().safeParse(reference);
  const reconciled = useRef(false);
  useCommerceRefresh();
  useEffect(() => {
    if (reconciled.current || !returned.success || !user) return;
    reconciled.current = true;
    mutation.mutate({ service: 'paypal-membership', body: { action: 'capture', reference: returned.data } });
  }, [returned.success, returned.data, user, mutation]);
  const current = pass.data?.memberships.find((m) => !['CANCELLED', 'EXPIRED'].includes(m.status));
  const period = pass.data?.period ?? null;
  const awaiting = Boolean(current?.paypal_order_id && !period);
  return <View style={{ gap: 16 }}>
    <ClubTitle>NómadaLingo Club Pass</ClubTitle>
    <SandboxNotice />
    {!isCommerceWebsite ? <>
      <ClubBody>{es ? 'Club Pass es para encuentros presenciales en Punta Cana. Compra o gestiona tu pase anual en nuestro sitio web, no dentro de la app. Usa la misma cuenta al iniciar sesión allí.' : 'Club Pass is for in-person Punta Cana meetups. Buy or manage your annual pass on our website, not inside the app. Sign in there with the same account.'}</ClubBody>
      <ClubButton label={es ? 'Ver Club Pass en la web' : 'View Club Pass on website'} onPress={() => { void openCommerceWebsite('/club-pass').catch(() => setError(es ? 'No se pudo abrir el sitio web.' : 'Could not open the website.')); }} />
    </> : null}
    {Platform.OS === 'web' ? <>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <ClubBody bold size={24}>US$300</ClubBody>
        <ClubBody muted>{es ? 'pase anual' : 'annual pass'}</ClubBody>
      </View>
      <ClubBody>{es
        ? 'Un solo pago por 12 meses de acceso. Sin renovación automática. Incluye un intercambio presencial de español e inglés por cada mes del pase (12 en total) y reserva con 48 horas de anticipación en encuentros seleccionados de Punta Cana. Busca la etiqueta “Incluido con Club Pass” en el calendario. Cupos limitados.'
        : 'One payment for 12 months of access. No automatic renewal. Includes one in-person Spanish–English exchange for each month of the pass (12 in total) and lets you book selected Punta Cana meetups 48 hours early. Look for “Included with Club Pass” on the calendar. Limited availability.'}</ClubBody>
      <ClubBody muted size={13}>{es ? 'Cada intercambio debe celebrarse dentro de su mes del período pagado. Los cupos no utilizados no se acumulan. Los encuentros con precio separado requieren entrada. El pase no se reembolsa una vez usado un intercambio.' : 'Each exchange must take place within its month of the paid period. Unused allowances do not roll over. Separately priced events still require a ticket. The pass is not refundable once an exchange has been used.'}</ClubBody>
    </> : null}
    {!commerceEnabled && isCommerceWebsite ? <ClubBody>{es ? 'La venta del pase aún no está disponible.' : 'Pass sales are not available yet.'}</ClubBody> : !user ?
      <ClubButton label={es ? 'Iniciar sesión' : 'Sign in'} onPress={() => router.push(authHref(returned.success ? `/club-pass?reference=${returned.data}` : '/club-pass'))} /> : <>
        {pass.isLoading ? <ClubBody>{es ? 'Comprobando pase…' : 'Checking pass…'}</ClubBody> : null}
        {mutation.isPending ? <ClubBody muted>{es ? 'Verificando el pago con PayPal…' : 'Verifying payment with PayPal…'}</ClubBody> : null}
        {period ? <ClubPanel><ClubBody bold>{es ? 'Club Pass activo' : 'Club Pass active'}</ClubBody>
          <ClubBody>{es ? 'Acceso pagado hasta: ' : 'Paid access through: '}{new Date(period.ends_at).toLocaleDateString(language)}</ClubBody>
          <ClubBody muted size={13}>{es ? 'Un intercambio incluido por mes.' : 'One included exchange per month.'}</ClubBody></ClubPanel>
          : <ClubBody>{es ? 'Sin período de pase vigente.' : 'No current pass period.'}</ClubBody>}
        {isCommerceWebsite && commerceEnabled && !pass.isLoading && !pass.error ? <View style={{ gap: 10, alignItems: 'flex-start' }}>
          {!period && !awaiting ? <ClubButton disabled={mutation.isPending} label={current ? (es ? 'Reintentar pago' : 'Retry payment') : (es ? 'Comprar el pase anual' : 'Buy the annual pass')}
            onPress={() => mutation.mutate({ service: 'paypal-membership', body: { action: 'create' } }, {
              onSuccess: (r) => { if (r.approvalUrl) void openApproval(r.approvalUrl).catch(() => setError(es ? 'No se pudo abrir PayPal.' : 'Could not open PayPal.')); },
            })} /> : null}
          {awaiting ? <>
            {current?.approval_url ? <ClubButton disabled={mutation.isPending} label={es ? 'Continuar con PayPal' : 'Continue with PayPal'}
              onPress={() => { void openApproval(current.approval_url!).catch(() => setError(es ? 'No se pudo abrir PayPal.' : 'Could not open PayPal.')); }} /> : null}
            <ClubButton quiet disabled={mutation.isPending} label={es ? 'Comprobar pago' : 'Check payment'}
              onPress={() => mutation.mutate({ service: 'paypal-membership', body: { action: 'capture', reference: current!.id } })} />
          </> : null}
          {period ? <ClubButton quiet disabled={mutation.isPending} label={es ? 'Actualizar estado de PayPal' : 'Refresh PayPal status'}
            onPress={() => mutation.mutate({ service: 'paypal-membership', body: { action: 'status', reference: current!.id } })} /> : null}
        </View> : null}
        {offers.data?.map((offer) => <ClubPanel key={offer.id}>
          <ClubBody bold>{es ? offer.benefit_es : offer.benefit_en}</ClubBody><ClubBody>{offer.location}</ClubBody>
          <ClubBody muted>{es ? offer.requirements_es : offer.requirements_en}</ClubBody>
          {period ? <ClubButton quiet label={es ? 'Obtener código' : 'Get code'} onPress={() => {
            setError(''); void commerceRpc('claim_club_perk', { target_offer: offer.id }, z.object({ code: z.string() }))
              .then((r) => setCode(r.code)).catch((e: unknown) => setError(e instanceof Error ? e.message : 'Offer unavailable'));
          }} /> : null}
        </ClubPanel>)}
        {code ? <ClubNote tone="success">{code}</ClubNote> : null}
      </>}
    {error || mutation.error || pass.error || offers.error ? <ClubNote tone="error">{errorText(error || mutation.error?.message || pass.error?.message || offers.error?.message, language)}</ClubNote> : null}
  </View>;
}
