import { createClient } from '@supabase/supabase-js'

export const configured = !!import.meta.env.VITE_SUPABASE_URL
export const supa = createClient(
  import.meta.env.VITE_SUPABASE_URL || 'http://localhost',
  import.meta.env.VITE_SUPABASE_KEY || 'none',
  { auth: { detectSessionInUrl: false, storageKey: 'noto-auth' } },
)

export class CallError extends Error {
  constructor(message: string, public final: boolean) { super(message) }
}

/** Ruft eine Datenbankfunktion auf. `final` = der Server hat abgelehnt, Wiederholen hilft nicht. */
export async function call<T = void>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supa.rpc(fn, args)
  if (error) throw new CallError(error.message, /^(42501|2[23]\w{3}|P0001)$/.test(error.code || ''))
  return data as T
}
