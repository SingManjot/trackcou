import { createClient } from '@supabase/supabase-js'

const url: string | undefined = import.meta.env.VITE_SUPABASE_URL
const key: string | undefined = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

/** Null until .env.local is filled in, so the app can explain what is missing. */
export const supabase = url && key ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null
