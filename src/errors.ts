const MESSAGES: Record<string, string> = {
  // Supabase Auth
  access_denied: 'Google sign-in was cancelled. Try again when you are ready.',
  over_request_rate_limit: 'Too many tries. Wait a few minutes and try again.',
  signup_disabled: 'New sign-ups are closed at the moment.',
  // Our own database functions
  invalid_code: 'That code is wrong, already used or expired. Ask your partner for a new one.',
  own_code: "That's your own code. Your partner needs to enter it on their phone.",
  couple_full: 'That couple already has two people.',
  task_missing: 'That task is no longer there.',
  goal_missing: 'That goal is no longer there.',
  cannot_change_repeat: "This task's repeat can't be changed that way. Add a new task instead.",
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
