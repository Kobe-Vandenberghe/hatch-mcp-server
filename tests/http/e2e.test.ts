import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { createHttpApp } from '../../src/presentation/http/createHttpApp.js'
import { loadConfig } from '../../src/infrastructure/config/Config.js'
import { FetchHatchApi } from '../../src/infrastructure/http/FetchHatchApi.js'
import { Logger } from '../../src/infrastructure/logging/Logger.js'
import { connect as netConnect, type Socket } from 'node:net'

const KEY_ONE = 'ak_e2e_key_one'
const KEY_TWO = 'ak_e2e_key_two'
const PROJECT_UUID = '123e4567-e89b-12d3-a456-426614174000'

interface CapturedRequest {
  method: string | undefined
  url: string | undefined
  authorization: string | undefined
}

interface TestHarness {
  appServer: Server
  appPort: number
  hatchServer: Server
  hatchPort: number
  requests: CapturedRequest[]
  logLines: string[]
  close: () => Promise<void>
}

async function startHarness(): Promise<TestHarness> {
  const requests: CapturedRequest[] = []
  const hatchServer = createServer((req, res) => {
    requests.push({
      method: req.method,
      url: req.url,
      authorization: req.headers.authorization,
    })
    const json = (body: unknown, status = 200): void => {
      res.writeHead(status, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(body))
    }
    if (req.url === '/api/projects' && req.method === 'GET') {
      json({ projects: [{ id: PROJECT_UUID, name: 'demo', projectType: 'WEBSITE' }] })
    } else if (req.url === '/api/iam/me' && req.method === 'GET') {
      json({ id: 'user-1', email: 'user@example.com', username: 'user', role: 'OWNER' })
    } else if (req.method === 'DELETE' && req.url?.startsWith('/api/projects/')) {
      res.writeHead(202)
      res.end()
    } else {
      json({ title: 'Not found', status: 404, detail: 'no such endpoint in the fake' }, 404)
    }
  })
  await new Promise<void>((resolve) => hatchServer.listen(0, '127.0.0.1', resolve))
  const hatchPort = (hatchServer.address() as AddressInfo).port

  const logLines: string[] = []
  const config = loadConfig({
    HATCH_API_BASE_URL: `http://127.0.0.1:${hatchPort}`,
    PORT: '0',
    HATCH_REQUEST_TIMEOUT_MS: '5000',
  })
  const logger = new Logger('info', (line) => logLines.push(line))
  const appServer = createHttpApp({
    settings: {
      mcpPath: '/mcp',
      maxBodyBytes: 1048576,
      allowedOrigins: [],
      allowedHosts: [],
    },
    logger,
    hatchApiFactory: (apiKey) =>
      new FetchHatchApi({
        baseUrl: config.hatchApiBaseUrl,
        timeoutMs: config.hatchRequestTimeoutMs,
        apiKey,
      }),
  })
  await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', resolve))
  const appPort = (appServer.address() as AddressInfo).port

  return {
    appServer,
    appPort,
    hatchServer,
    hatchPort,
    requests,
    logLines,
    close: async () => {
      await new Promise<void>((resolve) => appServer.close(() => resolve()))
      await new Promise<void>((resolve) => hatchServer.close(() => resolve()))
    },
  }
}

async function connect(client: Client, transport: StreamableHTTPClientTransport): Promise<Client> {
  await client.connect(transport)
  return client
}

describe('HTTP end-to-end', () => {
  it('serves tools and Hatch calls with per-request keys (AC1, AC2, AC7, AC8)', async () => {
    const harness = await startHarness()
    try {
      // /healthz is public and reaches no Hatch endpoint
      const health = await fetch(`http://127.0.0.1:${harness.appPort}/healthz`)
      assert.equal(health.status, 200)
      assert.equal(await health.text(), 'ok')
      const healthCalls = harness.requests.length

      // First client with key one
      const clientOneTransport = new StreamableHTTPClientTransport(
        new URL(`http://127.0.0.1:${harness.appPort}/mcp`),
        { requestInit: { headers: { Authorization: `Bearer ${KEY_ONE}` } } },
      )
      const clientOne = await connect(
        new Client({ name: 'client-one', version: '1.0.0' }),
        clientOneTransport,
      )

      const tools = await clientOne.listTools()
      assert.equal(tools.tools.length, 19)

      const listResult = (await clientOne.callTool({ name: 'hatch_list_projects' })) as {
        content: { type: string; text: string }[]
        isError?: boolean
      }
      assert.notEqual(listResult.isError, true)
      const listText = listResult.content[0]?.text ?? ''
      assert.deepEqual(JSON.parse(listText), {
        projects: [{ id: PROJECT_UUID, name: 'demo', projectType: 'WEBSITE' }],
      })

      const deleteResult = (await clientOne.callTool({
        name: 'hatch_delete_project',
        arguments: { projectId: PROJECT_UUID },
      })) as { content: { type: string; text: string }[]; isError?: boolean }
      assert.notEqual(deleteResult.isError, true)
      assert.match(deleteResult.content[0]?.text ?? '', /202/)

      const deleteCalls = harness.requests.filter((r) => r.method === 'DELETE')
      assert.equal(deleteCalls.length, 1)
      const deleteCall = deleteCalls[0]
      assert.ok(deleteCall)
      assert.equal(deleteCall.url, `/api/projects/${PROJECT_UUID}`)
      assert.equal(deleteCall.authorization, `Bearer ${KEY_ONE}`)
      const projectGets = harness.requests.filter((r) => r.url === '/api/projects' && r.method === 'GET')
      assert.ok(projectGets.every((r) => r.authorization === `Bearer ${KEY_ONE}`))
      assert.ok(harness.requests.length > healthCalls)

      // Second client with a different key: keys never mix (AC2)
      const clientTwo = await connect(
        new Client({ name: 'client-two', version: '1.0.0' }),
        new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${harness.appPort}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${KEY_TWO}` } },
        }),
      )
      const meResult = (await clientTwo.callTool({ name: 'hatch_get_current_user' })) as {
        content: { type: string; text: string }[]
        isError?: boolean
      }
      assert.notEqual(meResult.isError, true)
      assert.deepEqual(JSON.parse(meResult.content[0]?.text ?? '{}'), {
        id: 'user-1',
        email: 'user@example.com',
        username: 'user',
        role: 'OWNER',
      })
      const meCalls = harness.requests.filter((r) => r.url === '/api/iam/me')
      assert.ok(meCalls.length >= 1)
      assert.ok(meCalls.every((r) => r.authorization === `Bearer ${KEY_TWO}`))

      await clientOne.close()
      await clientTwo.close()
    } finally {
      await harness.close()
    }
  })

  it('answers 401 without a key and calls no Hatch endpoint (AC1)', async () => {
    const harness = await startHarness()
    try {
      const callsBefore = harness.requests.length
      const response = await fetch(`http://127.0.0.1:${harness.appPort}/mcp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', method: 'initialize', params: {}, id: 1 }),
      })
      assert.equal(response.status, 401)
      assert.equal(response.headers.get('www-authenticate'), 'Bearer realm="hatch"')
      const body = (await response.json()) as { error?: { message?: string } }
      assert.ok(body.error?.message)
      assert.equal(harness.requests.length, callsBefore)
    } finally {
      await harness.close()
    }
  })

  it('answers 405 for GET and DELETE on the MCP path', async () => {
    const harness = await startHarness()
    try {
      const getUrl = `http://127.0.0.1:${harness.appPort}/mcp`
      const getResponse = await fetch(getUrl, {
        method: 'GET',
        headers: { Authorization: `Bearer ${KEY_ONE}` },
      })
      assert.equal(getResponse.status, 405)
      const deleteResponse = await fetch(getUrl, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${KEY_ONE}` },
      })
      assert.equal(deleteResponse.status, 405)
    } finally {
      await harness.close()
    }
  })

  it('never writes an API key into the captured logs (AC3)', async () => {
    const harness = await startHarness()
    try {
      const client = await connect(
        new Client({ name: 'log-client', version: '1.0.0' }),
        new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${harness.appPort}/mcp`), {
          requestInit: { headers: { Authorization: `Bearer ${KEY_ONE}` } },
        }),
      )
      await client.listTools()
      await client.callTool({ name: 'hatch_list_projects' })
      await client.close()
      assert.ok(harness.logLines.length > 0)
      for (const line of harness.logLines) {
        assert.ok(!line.includes(KEY_ONE), `log line leaked the key: ${line}`)
        assert.ok(!line.includes('ak_'), `log line contains an ak_ token: ${line}`)
      }
    } finally {
      await harness.close()
    }
  })
})

describe('HTTP robustness', () => {
  it('answers 400 to a malformed request target and keeps serving (F1)', async () => {
    const harness = await startHarness()
    try {
      const raw = await sendRaw(harness.appPort, 'GET http://[ HTTP/1.1\r\nHost: localhost\r\n\r\n')
      assert.match(raw, /HTTP\/1\.1 400/)
      const health = await fetch(`http://127.0.0.1:${harness.appPort}/healthz`)
      assert.equal(health.status, 200)
    } finally {
      await harness.close()
    }
  })

  it('rejects bodies above MAX_BODY_BYTES with 413 (F2)', async () => {
    const harness = await startHarness()
    try {
      // Early reject via Content-Length header, without sending the body.
      const early = await sendRaw(
        harness.appPort,
        `POST /mcp HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer ${KEY_ONE}\r\nContent-Length: 99999999\r\n\r\n`,
      )
      assert.match(early, /HTTP\/1\.1 413/)

      // Reject while streaming a body larger than the limit. The server stops
      // reading, answers 413 and may reset the connection while the oversized
      // body is still in flight; both outcomes are acceptable.
      try {
        const streamed = await sendRaw(
          harness.appPort,
          `POST /mcp HTTP/1.1\r\nHost: localhost\r\nAuthorization: Bearer ${KEY_ONE}\r\n`
            + `Content-Type: application/json\r\nContent-Length: 1048577\r\n\r\n`
            + 'x'.repeat(1048577),
        )
        assert.match(streamed, /HTTP\/1\.1 413/)
      } catch (error) {
        assert.ok(
          ['ECONNRESET', 'EPIPE'].includes((error as NodeJS.ErrnoException).code ?? ''),
          `unexpected error: ${String(error)}`,
        )
      }

      // The server still serves other requests afterwards.
      const health = await fetch(`http://127.0.0.1:${harness.appPort}/healthz`)
      assert.equal(health.status, 200)
    } finally {
      await harness.close()
    }
  })
})

/** Sends a raw request over a TCP socket and returns everything the server answers. */
function sendRaw(port: number, payload: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket: Socket = netConnect(port, '127.0.0.1')
    let data = ''
    socket.on('connect', () => socket.write(payload))
    socket.on('data', (chunk: Buffer) => {
      data += chunk.toString('utf8')
      socket.end()
    })
    socket.on('close', () => resolve(data))
    socket.on('error', reject)
  })
}
