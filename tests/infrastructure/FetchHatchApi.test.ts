import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { HatchApiError } from '../../src/application/HatchApiError.js'
import { ApiKey } from '../../src/domain/ApiKey.js'
import { FetchHatchApi } from '../../src/infrastructure/http/FetchHatchApi.js'

const KEY = ApiKey.create('ak_fetch_test_key')
const BASE = 'https://hatch.example.com'
const PROJECT_UUID = '123e4567-e89b-12d3-a456-426614174000'

interface RecordedCall {
  url: URL
  method: string
  headers: Record<string, string>
  body: string | undefined
}

interface FakeFetch {
  api: FetchHatchApi
  calls: RecordedCall[]
  respondWith: (response: Response) => void
  throwWith: (error: Error) => void
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

function createFakeFetch(): FakeFetch {
  const calls: RecordedCall[] = []
  let behavior: () => Response = () => jsonResponse({})
  const fetchImpl = (async (input: unknown, init?: unknown) => {
    const headers: Record<string, string> = {}
    const headerBag = new Headers((init as RequestInit | undefined)?.headers)
    headerBag.forEach((value, header) => {
      headers[header] = value
    })
    calls.push({
      url: new URL(String(input)),
      method: (init as RequestInit | undefined)?.method ?? 'GET',
      headers,
      body: typeof (init as RequestInit | undefined)?.body === 'string'
        ? ((init as RequestInit).body as string)
        : undefined,
    })
    return behavior()
  }) as unknown as typeof fetch
  const api = new FetchHatchApi({
    baseUrl: BASE,
    timeoutMs: 1000,
    apiKey: KEY,
    fetchImpl,
  })
  return {
    api,
    calls,
    respondWith: (response: Response) => {
      behavior = () => response
    },
    throwWith: (error: Error) => {
      behavior = () => {
        throw error
      }
    },
  }
}

/** Returns the single recorded call, failing the test when the count differs. */
function onlyCall(fake: FakeFetch): RecordedCall {
  assert.equal(fake.calls.length, 1)
  const call = fake.calls[0]
  assert.ok(call)
  return call
}

describe('FetchHatchApi', () => {
  it('sends GET with the caller key for listProjects (AC2)', async () => {
    const fake = createFakeFetch()
    fake.respondWith(jsonResponse({ projects: [] }))
    const result = await fake.api.listProjects()
    assert.deepEqual(result, { projects: [] })
    const call = onlyCall(fake)
    assert.equal(call.method, 'GET')
    assert.equal(call.url.toString(), 'https://hatch.example.com/api/projects')
    assert.equal(call.headers['authorization'], 'Bearer ak_fetch_test_key')
  })

  it('URL-encodes path segments', async () => {
    const fake = createFakeFetch()
    fake.respondWith(jsonResponse({ project: {} }))
    await fake.api.getProject(PROJECT_UUID)
    assert.equal(onlyCall(fake).url.pathname, `/api/projects/${PROJECT_UUID}`)
  })

  it('sends POST with a JSON body for createProject', async () => {
    const fake = createFakeFetch()
    fake.respondWith(jsonResponse({ project: { id: 'p1' } }))
    await fake.api.createProject({
      projectType: 'WEBSITE',
      name: 'My Site',
      slug: 'my-site',
      repositoryId: 7,
      branch: 'main',
      buildProfile: 'NODE',
    })
    const call = onlyCall(fake)
    assert.equal(call.method, 'POST')
    assert.equal(call.url.pathname, '/api/projects')
    assert.equal(call.headers['content-type'], 'application/json')
    assert.deepEqual(JSON.parse(call.body ?? '{}'), {
      projectType: 'WEBSITE',
      name: 'My Site',
      slug: 'my-site',
      repositoryId: 7,
      branch: 'main',
      buildProfile: 'NODE',
    })
  })

  it('sends query parameters for deployment lists and omits empty ones', async () => {
    const fake = createFakeFetch()
    fake.respondWith(jsonResponse({ deployments: [] }))
    await fake.api.listProjectDeployments(PROJECT_UUID, {
      limit: 25,
      beforeId: '123e4567-e89b-12d3-a456-426614174009',
      beforeTime: '2026-01-01T00:00:00.000Z',
    })
    const call = onlyCall(fake)
    assert.equal(call.url.searchParams.get('limit'), '25')
    assert.equal(call.url.searchParams.get('beforeId'), '123e4567-e89b-12d3-a456-426614174009')
    assert.equal(call.url.searchParams.get('beforeTime'), '2026-01-01T00:00:00.000Z')

    const fake2 = createFakeFetch()
    fake2.respondWith(jsonResponse({ repositories: [] }))
    await fake2.api.listRepositories(undefined)
    assert.equal(onlyCall(fake2).url.search, '')
  })

  it('returns null for 202 (deleteProject) and 204 (deleteEnvVar) and still sends the key', async () => {
    const fake = createFakeFetch()
    fake.respondWith(new Response(null, { status: 202 }))
    assert.equal(await fake.api.deleteProject(PROJECT_UUID), null)
    const deleteCall = onlyCall(fake)
    assert.equal(deleteCall.method, 'DELETE')
    assert.equal(deleteCall.headers['authorization'], 'Bearer ak_fetch_test_key')

    fake.respondWith(new Response(null, { status: 204 }))
    assert.equal(await fake.api.deleteEnvVar(PROJECT_UUID, PROJECT_UUID), null)
    assert.equal(fake.calls[1]?.url.pathname, `/api/projects/${PROJECT_UUID}/env-vars/${PROJECT_UUID}`)
  })

  it('sends an empty JSON object body when deploying and parses a 202 JSON body', async () => {
    const fake = createFakeFetch()
    fake.respondWith(jsonResponse({ deploymentId: 'd', buildAttemptId: 'b', status: 'QUEUED' }, 202))
    const result = await fake.api.deployProject(PROJECT_UUID)
    assert.deepEqual(result, { deploymentId: 'd', buildAttemptId: 'b', status: 'QUEUED' })
    const call = onlyCall(fake)
    assert.equal(call.method, 'POST')
    assert.equal(call.body, '{}')
  })

  it('maps problem+json errors to HatchApiError with status, title and detail', async () => {
    const fake = createFakeFetch()
    fake.respondWith(
      jsonResponse({ title: 'Validation failed', status: 422, detail: 'slug already exists' }, 422),
    )
    const error = await fake.api.getProject(PROJECT_UUID).then(
      () => {
        throw new Error('expected rejection')
      },
      (caught: unknown) => caught,
    )
    assert.ok(error instanceof HatchApiError)
    assert.equal(error.status, 422)
    assert.equal(error.title, 'Validation failed')
    assert.equal(error.detail, 'slug already exists')
  })

  it('maps non-JSON errors to a statusText title', async () => {
    const fake = createFakeFetch()
    fake.respondWith(new Response('upstream exploded', { status: 502, statusText: 'Bad Gateway' }))
    await assert.rejects(fake.api.listProjects(), (error: unknown) => {
      assert.ok(error instanceof HatchApiError)
      assert.equal(error.status, 502)
      assert.equal(error.title, 'Bad Gateway')
      return true
    })
  })

  it('maps network failures to a 503 HatchApiError without the key', async () => {
    const fake = createFakeFetch()
    fake.throwWith(new Error('ECONNREFUSED'))
    await assert.rejects(fake.api.listProjects(), (error: unknown) => {
      assert.ok(error instanceof HatchApiError)
      assert.equal(error.status, 503)
      assert.ok(!error.message.includes('ak_fetch_test_key'))
      return true
    })
  })

  it('maps timeouts to a 504 HatchApiError', async () => {
    const fake = createFakeFetch()
    const timeoutError = new Error('The operation was aborted due to timeout')
    timeoutError.name = 'TimeoutError'
    fake.throwWith(timeoutError)
    await assert.rejects(fake.api.listProjects(), (error: unknown) => {
      assert.ok(error instanceof HatchApiError)
      assert.equal(error.status, 504)
      assert.ok(!error.message.includes('ak_fetch_test_key'))
      return true
    })
  })

  it('rejects a 200 response that carries a non-object body', async () => {
    const fake = createFakeFetch()
    fake.respondWith(new Response('null', { status: 200 }))
    await assert.rejects(fake.api.listProjects(), HatchApiError)
  })
})
