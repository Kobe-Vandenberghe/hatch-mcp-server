/**
 * Masks `ak_…` API key tokens. The pattern requires a word boundary before
 * `ak_` and at least 8 key characters, so ordinary words like `break_even`
 * are never rewritten.
 */
const AK_TOKEN_PATTERN = /\bak_[A-Za-z0-9_-]{8,}/g

const REDACTED = '[REDACTED]'

export function redactAkTokens(value: string): string {
  return value.replace(AK_TOKEN_PATTERN, REDACTED)
}
