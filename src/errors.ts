const MESSAGES: Record<string, string> = {
  // Supabase Auth
  otp_expired: 'That code is wrong or has expired. Check it, or send a new one.',
  over_email_send_rate_limit: 'Too many emails sent. Wait a while and try again.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes and try again.',
  email_address_invalid: "That email address doesn't look right.",
  email_address_not_authorized: "The app can't send email to this address yet.",
  signup_disabled: "New sign-ups are closed at the moment.",
  validation_failed: "That doesn't look right. Check it and try again.",
  // Our own database functions
  invalid_code: 'That code is wrong, already used or expired. Ask your partner for a new one.',
  own_code: "That's your own code. Your partner needs to enter it on their phone.",
  couple_full: 'That couple already has two people.',
  already_in_couple: "You're already linked with a partner.",
}

export function explain(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string }
  const known = MESSAGES[code ?? ''] ?? MESSAGES[message ?? '']
  if (known) return known
  if (!navigator.onLine) return "You're offline. Connect to the internet and try again."
  console.error(error)
  return 'Something went wrong. Please try again.'
}
