import type { LogLevel } from '../config/Config.js'

const AK_TOKEN_PATTERN = /ak_[A-Za-z0-9_-]+/g
const REDACTED = '[REDACTED]'

const LEVEL_WEIGHTS: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
}

export type LogFields = Record<string, unknown>
export type LogSink = (line: string) => void

/** Replaces any `ak_…` token in a string. */
export function redactAkTokens(value: string): string {
  return value.replace(AK_TOKEN_PATTERN, REDACTED)
}

function redactValue(value: unknown, key?: string): unknown {
  if (typeof value === 'string') {
    if (key !== undefined && key.toLowerCase() === 'authorization') {
      return REDACTED
    }
    return redactAkTokens(value)
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item))
  }
  if (value !== null && typeof value === 'object') {
    const result: Record<string, unknown> = {}
    for (const [entryKey, entryValue] of Object.entries(value as Record<string, unknown>)) {
      result[entryKey] = redactValue(entryValue, entryKey)
    }
    return result
  }
  return value
}

/**
 * JSON-lines logger. Every message and field is redacted before it is written:
 * the `authorization` key becomes `[REDACTED]` and any `ak_…` token is masked.
 */
export class Logger {
  private readonly threshold: number

  constructor(
    level: LogLevel,
    private readonly sink: LogSink,
  ) {
    this.threshold = LEVEL_WEIGHTS[level]
  }

  debug(message: string, fields?: LogFields): void {
    this.emit('debug', message, fields)
  }

  info(message: string, fields?: LogFields): void {
    this.emit('info', message, fields)
  }

  warn(message: string, fields?: LogFields): void {
    this.emit('warn', message, fields)
  }

  error(message: string, fields?: LogFields): void {
    this.emit('error', message, fields)
  }

  private emit(level: LogLevel, message: string, fields?: LogFields): void {
    if (LEVEL_WEIGHTS[level] < this.threshold) {
      return
    }
    const line: Record<string, unknown> = {
      time: new Date().toISOString(),
      level,
      message: redactValue(message),
    }
    if (fields !== undefined) {
      Object.assign(line, redactValue(fields) as Record<string, unknown>)
    }
    this.sink(JSON.stringify(line))
  }
}
