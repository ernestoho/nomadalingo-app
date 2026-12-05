import { useLocalSearchParams, router } from 'expo-router';
import { Linking, Platform } from 'react-native';
import { z } from 'zod';
import { ClubBody, ClubButton, ClubNote, ClubPage, ClubTitle } from '@/components/ClubChrome';
import { usePaymentMutation, useMyPayments, useCommerceRefresh } from '@/lib/data/commerce';
import { useAuth } from '@/lib/auth';
import { useI18n } from '@/lib/i18n';
import { authHref } from '@/lib/navigation';
import { errorText, paymentLabel } from '@/components/Commerce';

export default function PaymentReturn() {
  const params = useLocalSearchParams<{ reference?: string; result?: string }>();
  const reference = z.string().uuid().safeParse(params.reference);
  const { user } = useAuth(); const { language } = useI18n(); const es = language === 'es';
  const mutation = usePaymentMutation(); const payments = useMyPayments(); useCommerceRefresh();
  const booking = reference.success ? payments.data?.find((p) => p.id === reference.data) : null;
  return <ClubPage>
    <ClubTitle>{es ? 'Estado de tu pago' : 'Your payment status'}</ClubTitle>
    <ClubBody>{booking ? paymentLabel(booking.state, es) : es ? 'La aprobación de PayPal no confirma tu entrada. Verificaremos el pago y tu reserva.' : 'PayPal approval does not confirm your ticket. We will verify payment and your booking.'}</ClubBody>
    {!reference.success ? <ClubNote tone="error">{es ? 'Referencia no válida.' : 'Invalid reference.'}</ClubNote> : <>
      {user ? <ClubButton disabled={mutation.isPending} label={es ? 'Comprobar reserva' : 'Check booking'} onPress={() => mutation.mutate({ service: 'paypal-checkout', body: { action: 'capture', reference: reference.data } })} />
        : <ClubButton label={es ? 'Iniciar sesión' : 'Sign in'} onPress={() => router.push(authHref(`/payments/${params.result ?? 'return'}?reference=${reference.data}`))} />}
      {user && params.result === 'cancel' ? <ClubButton quiet disabled={mutation.isPending} label={es ? 'Cancelar este intento de pago' : 'Cancel this checkout attempt'}
        onPress={() => mutation.mutate({ service: 'paypal-checkout', body: { action: 'cancel', reference: reference.data } })} /> : null}
      {Platform.OS === 'web' ? <ClubButton quiet label={es ? 'Abrir NómadaLingo' : 'Open NómadaLingo'}
        onPress={() => { void Linking.openURL(`nomadalingo://payments/return?reference=${encodeURIComponent(reference.data)}`); }} /> : null}
    </>}
    {mutation.error ? <ClubNote tone="error">{errorText(mutation.error.message, language)}</ClubNote> : null}
    <ClubButton quiet label={es ? 'Mis reservas' : 'My bookings'} onPress={() => router.push('/(tabs)/my-events')} />
  </ClubPage>;
}
