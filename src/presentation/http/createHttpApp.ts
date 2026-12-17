import {
  StreamableHTTPServerTransport,
} from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from 'node:http'
import type { ApiKey } from '../../domain/ApiKey.js'
import { FetchHatchApi } from '../../infrastructure/http/FetchHatchApi.js'
import type { Logger } from '../../infrastructure/logging/Logger.js'
import type { Config } from '../../infrastructure/config/Config.js'
import { createMcpServer } from '../mcp/createMcpServer.js'
import { authenticateRequest, unauthorizedResponse } from './bearerAuth.js'

export interface HttpAppOptions {
  config: Config
  logger: Logger
}

function sendJson(response: ServerResponse, status: number, headers: Record<string, string>, body: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json', ...headers })
  response.end(JSON.stringify(body))
}

function matchesPath(pathname: string, configured: string): boolean {
  return pathname === configured || pathname === `${configured}/`
}

function originAllowed(config: Config, origin: string | undefined): boolean {
  if (config.allowedOrigins.length === 0 || origin === undefined) {
    return true
  }
  return config.allowedOrigins.includes(origin)
}

function hostAllowed(config: Config, host: string | undefined): boolean {
  if (config.allowedHosts.length === 0 || host === undefined) {
    return true
  }
  return config.allowedHosts.includes(host)
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    request.on('data', (chunk: Buffer) => chunks.push(chunk))
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')))
    request.on('error', reject)
  })
}

async function handleMcpPost(
  request: IncomingMessage,
  response: ServerResponse,
  options: HttpAppOptions,
  apiKey: ApiKey,
): Promise<void> {
  const raw = await readBody(request)
  let parsedBody: unknown
  try {
    parsedBody = JSON.parse(raw)
  } catch {
    sendJson(response, 400, {}, { error: 'Request body must be JSON' })
    return
  }
  const hatchApi = new FetchHatchApi({
    baseUrl: options.config.hatchApiBaseUrl,
    timeoutMs: options.config.hatchRequestTimeoutMs,
    apiKey,
  })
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
  const { config, logger } = options
  return createServer((request, response) => {
    void handleRequest(request, response, options)
  })

  async function handleRequest(request: IncomingMessage, response: ServerResponse, appOptions: HttpAppOptions): Promise<void> {
    const startedAt = Date.now()
    const url = new URL(request.url ?? '/', 'http://localhost')
    const method = request.method ?? 'GET'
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

    if (!matchesPath(url.pathname, config.mcpPath)) {
      sendJson(response, 404, {}, { error: 'Not found' })
      return
    }

    if (!originAllowed(config, request.headers.origin)) {
      sendJson(response, 403, {}, { error: 'Origin not allowed' })
      return
    }
    if (!hostAllowed(config, request.headers.host)) {
      sendJson(response, 403, {}, { error: 'Host not allowed' })
      return
    }

    const auth = authenticateRequest(request)
    if (!auth.ok) {
      const unauthorized = unauthorizedResponse()
      sendJson(response, unauthorized.status, unauthorized.headers, JSON.parse(unauthorized.body))
      return
    }

    if (method !== 'POST') {
      sendJson(response, 405, { Allow: 'POST' }, { error: 'Method not allowed; the MCP endpoint is stateless and only accepts POST' })
      return
    }

    try {
      await handleMcpPost(request, response, appOptions, auth.apiKey)
    } catch (error) {
      if (!response.headersSent) {
        sendJson(response, 500, {}, { error: 'Internal server error' })
      } else {
        response.end()
      }
      logger.error('mcp request failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
}
