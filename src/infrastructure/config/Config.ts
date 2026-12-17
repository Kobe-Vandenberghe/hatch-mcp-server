import { z } from 'zod'

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const
export type LogLevel = (typeof LOG_LEVELS)[number]

export interface Config {
  hatchApiBaseUrl: string
  port: number
  host: string
  mcpPath: string
  hatchRequestTimeoutMs: number
  maxBodyBytes: number
  allowedOrigins: string[]
  allowedHosts: string[]
  logLevel: LogLevel
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ConfigError'
  }
}

const envSchema = z.object({
  HATCH_API_BASE_URL: z.string().min(1, 'HATCH_API_BASE_URL is required'),
  PORT: z.coerce.number().int().min(0).max(65535).default(3000),
  HOST: z.string().min(1).default('0.0.0.0'),
  MCP_PATH: z
    .string()
    .startsWith('/')
    .regex(/^[^?#\s]+$/, 'MCP_PATH must be a path without query, fragment or whitespace')
    .default('/mcp'),
  HATCH_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(15000),
  MAX_BODY_BYTES: z.coerce.number().int().positive().default(1048576),
  ALLOWED_ORIGINS: z.string().default(''),
  ALLOWED_HOSTS: z.string().default(''),
  LOG_LEVEL: z.enum(LOG_LEVELS).default('info'),
})

function csv(value: string): string[] {
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1'
}

function validateBaseUrl(value: string): string {
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new ConfigError(`HATCH_API_BASE_URL "${value}" is not a valid URL`)
  }
  if (url.protocol !== 'https:' && !isLocalHost(url.hostname)) {
    throw new ConfigError(
      `HATCH_API_BASE_URL must use https:// (http:// is only allowed for localhost or 127.0.0.1), got "${value}"`,
    )
  }
  return value
}

/** Parses configuration from environment variables; fails fast on any problem. */
export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const parsed = envSchema.safeParse(env)
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ')
    throw new ConfigError(`invalid configuration: ${issues}`)
  }
  return {
    hatchApiBaseUrl: validateBaseUrl(parsed.data.HATCH_API_BASE_URL),
    port: parsed.data.PORT,
    host: parsed.data.HOST,
    mcpPath: parsed.data.MCP_PATH.replace(/\/+$/, '') || '/',
    hatchRequestTimeoutMs: parsed.data.HATCH_REQUEST_TIMEOUT_MS,
    maxBodyBytes: parsed.data.MAX_BODY_BYTES,
    allowedOrigins: csv(parsed.data.ALLOWED_ORIGINS),
    allowedHosts: csv(parsed.data.ALLOWED_HOSTS),
    logLevel: parsed.data.LOG_LEVEL,
  }
}
