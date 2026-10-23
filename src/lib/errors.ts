/** Error, Supabase PostgrestError/AuthError gibi düz nesneleri okunur mesaja çevirir. */
export function errorMessage(err: unknown): string {
  if (err instanceof Error) return err.message
  if (err && typeof err === 'object') {
    const { message, code, hint } = err as { message?: string; code?: string; hint?: string }
    if (message) return [code && `[${code}]`, message, hint].filter(Boolean).join(' ')
  }
  return String(err)
}
