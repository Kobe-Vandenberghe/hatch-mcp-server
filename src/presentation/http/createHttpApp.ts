import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { ApiKey } from '../../domain/ApiKey.js'
import type { HatchApiFactory } from '../../application/ports/HatchApi.js'
import type { Logger as LoggerPort } from '../../application/ports/Logger.js'
import { createMcpServer } from '../mcp/createMcpServer.js'
import { authenticateRequest, unauthorizedResponse } from './bearerAuth.js'

/** Presentation-layer settings, independent of any infrastructure config loader. */
export interface HttpAppSettings {
  mcpPath: string
  maxBodyBytes: number
  allowedOrigins: string[]
  allowedHosts: string[]
}

export interface HttpAppOptions {
  settings: HttpAppSettings
  logger: LoggerPort
  hatchApiFactory: HatchApiFactory
}

function sendJson(response: ServerResponse, status: number, headers: Record<string, string>, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  response.end(JSON.stringify(body))
}

function matchesPath(pathname: string, configured: string): boolean {
  return pathname === configured || pathname === `${configured}/`
}

function originAllowed(settings: HttpAppSettings, origin: string | undefined): boolean {
  if (settings.allowedOrigins.length === 0 || origin === undefined) {
    return true
  }
  return settings.allowedOrigins.includes(origin)
}

function hostAllowed(settings: HttpAppSettings, host: string | undefined): boolean {
  if (settings.allowedHosts.length === 0 || host === undefined) {
    return true
  }
  return settings.allowedHosts.includes(host)
}

function contentLengthOf(request: IncomingMessage): number | undefined {
  const header = request.headers['content-length']
  if (header === undefined) {
    return undefined
  }
  const value = Number(header)
  return Number.isFinite(value) ? value : undefined
}

type BodyResult = { ok: true; body: string } | { ok: false }

/**
 * Reads the request body with a hard size limit: rejects early on a
 * `Content-Length` above the limit and stops reading once the counted bytes
 * exceed it. Resolves `{ ok: false }` when the body is too large.
 */
function readBody(request: IncomingMessage, maxBodyBytes: number): Promise<BodyResult> {
  const contentLength = contentLengthOf(request)
  if (contentLength !== undefined && contentLength > maxBodyBytes) {
    return Promise.resolve({ ok: false })
  }
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let total = 0
    let settled = false
    const finish = (result: BodyResult): void => {
      if (!settled) {
        settled = true
        resolve(result)
      }
    }
    request.on('data', (chunk: Buffer) => {
      total += chunk.length
      if (total > maxBodyBytes) {
        request.removeAllListeners('data')
        finish({ ok: false })
        return
      }
      chunks.push(chunk)
    })
    request.on('end', () => finish({ ok: true, body: Buffer.concat(chunks).toString('utf8') }))
    request.on('error', () => finish({ ok: false }))
  })
}

async function handleMcpPost(
  request: IncomingMessage,
  response: ServerResponse,
  options: HttpAppOptions,
  apiKey: ApiKey,
): Promise<void> {
  const body = await readBody(request, options.settings.maxBodyBytes)
  if (!body.ok) {
    sendJson(response, 413, { Connection: 'close' }, { error: 'Request body too large' })
    return
  }
  let parsedBody: unknown
  try {
    parsedBody = JSON.parse(body.body)
  } catch {
    sendJson(response, 400, {}, { error: 'Request body must be JSON' })
    return
  }
  const hatchApi = options.hatchApiFactory(apiKey)
  const server = createMcpServer(hatchApi)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
  response.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(request, response, parsedBody)
}

/** Creates the HTTP server: public `/healthz`, authenticated stateless MCP endpoint. */
export function createHttpApp(options: HttpAppOptions): Server {
  const { settings, logger } = options
  return createServer((request, response) => {
    handleRequest(request, response).catch((error: unknown) => {
      logger.error('request handling failed', {
        error: error instanceof Error ? error.message : String(error),
      })
      if (!response.headersSent) {
        sendJson(response, 500, {}, { error: 'Internal server error' })
      } else {
        response.end()
      }
    })
  })

  async function handleRequest(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const startedAt = Date.now()
    const method = request.method ?? 'GET'
    let url: URL
    try {
      url = new URL(request.url ?? '/', 'http://localhost')
    } catch {
      sendJson(response, 400, {}, { error: 'Malformed request target' })
      return
    }
    response.on('finish', () => {
      logger.info('request', {
        method,
        path: url.pathname,
        status: response.statusCode,
        durationMs: Date.now() - startedAt,
      })
    })

    if (url.pathname === '/healthz') {
      if (method === 'GET') {
        response.writeHead(200, { 'Content-Type': 'text/plain' })
        response.end('ok')
      } else {
        sendJson(response, 405, { Allow: 'GET' }, { error: 'Method not allowed' })
      }
      return
    }

    if (!matchesPath(url.pathname, settings.mcpPath)) {
      sendJson(response, 404, {}, { error: 'Not found' })
      return
    }

    if (!originAllowed(settings, request.headers.origin)) {
      sendJson(response, 403, {}, { error: 'Origin not allowed' })
      return
    }
    if (!hostAllowed(settings, request.headers.host)) {
      sendJson(response, 403, {}, { error: 'Host not allowed' })
      return
    }

    const auth = authenticateRequest(request)
    if (!auth.ok) {
      const unauthorized = unauthorizedResponse()
      sendJson(response, unauthorized.status, unauthorized.headers, unauthorized.body)
      return
    }

    if (method !== 'POST') {
      sendJson(response, 405, { Allow: 'POST' }, { error: 'Method not allowed; the MCP endpoint is stateless and only accepts POST' })
      return
    }

    try {
      await handleMcpPost(request, response, options, auth.apiKey)
    } catch (error) {
      logger.error('mcp request failed', {
        error: error instanceof Error ? error.message : String(error),
      })
      if (!response.headersSent) {
        sendJson(response, 500, {}, { error: 'Internal server error' })
      } else {
        response.end()
      }
    }
  }
}
