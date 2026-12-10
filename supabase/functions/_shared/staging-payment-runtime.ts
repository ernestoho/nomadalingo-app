export function assertStagingPaymentRuntime(url: string | undefined, mode: string | undefined) {
  if (url !== 'https://kaomvtrzmdzpbqjevaqq.supabase.co' || mode !== 'sandbox') throw new Error('staging_payment_environment_required');
  return 'sandbox' as const;
}
