import type { IncomingMessage } from 'node:http'
import { ApiKey } from '../../domain/ApiKey.js'

export type AuthResult = { ok: true; apiKey: ApiKey } | { ok: false }

interface JsonRpcErrorBody {
  jsonrpc: '2.0'
  error: { code: number; message: string }
  id: null
}

/** Builds the 401 response required when the bearer key is missing or malformed. */
export function unauthorizedResponse(): { status: 401; headers: Record<string, string>; body: JsonRpcErrorBody } {
  return {
    status: 401,
    headers: {
      'Content-Type': 'application/json',
      'WWW-Authenticate': 'Bearer realm="hatch"',
    },
    body: {
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Missing or invalid Authorization header. Send "Authorization: Bearer ak_…".',
      },
      id: null,
    },
  }
}

/**
 * Extracts and validates the `Authorization: Bearer ak_…` header of a request.
 * Returns `{ ok: false }` when the header is missing or the key is malformed.
 */
export function authenticateRequest(request: IncomingMessage): AuthResult {
  const header = request.headers.authorization
  if (header === undefined) {
    return { ok: false }
  }
  const [scheme, ...rest] = header.split(' ')
  if (scheme?.toLowerCase() !== 'bearer') {
    return { ok: false }
  }
  const value = rest.join(' ').trim()
  if (!/^ak_[A-Za-z0-9_-]+$/.test(value)) {
    return { ok: false }
  }
  return { ok: true, apiKey: ApiKey.create(value) }
}
