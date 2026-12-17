export type LogFields = Record<string, unknown>

/**
 * Port used by the presentation layer for JSON-lines logging. Infrastructure
 * provides the concrete implementation; nothing logged may contain an API key.
 */
export interface Logger {
  debug(message: string, fields?: LogFields): void
  info(message: string, fields?: LogFields): void
  warn(message: string, fields?: LogFields): void
  error(message: string, fields?: LogFields): void
}
