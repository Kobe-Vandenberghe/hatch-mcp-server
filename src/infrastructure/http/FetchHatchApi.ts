import type { JsonObject } from '../../application/ports/HatchApi.js'
import type {
  CreateEnvVarBody,
  CreateProjectBody,
  DeploymentCursor,
  HatchApi,
  LogQuery,
  UpdateBuildSettingsBody,
  UpdateEnvVarBody,
} from '../../application/ports/HatchApi.js'
import { HatchApiError } from '../../application/HatchApiError.js'
import type { ApiKey } from '../../domain/ApiKey.js'

export interface FetchHatchApiOptions {
  baseUrl: string
  timeoutMs: number
  apiKey: ApiKey
  fetchImpl?: typeof fetch
}

type QueryValue = string | number | boolean | undefined

interface RequestOptions {
  query?: Record<string, QueryValue>
  body?: unknown
}

interface ProblemDetails {
  title?: unknown
  status?: unknown
  detail?: unknown
}

const EMPTY_BODY_STATUSES = new Set([202, 204])

function buildUrl(baseUrl: string, path: string, query: Record<string, QueryValue> | undefined): URL {
  const url = new URL(baseUrl)
  const basePath = url.pathname.replace(/\/+$/, '')
  url.pathname = `${basePath}${path}`
  if (query !== undefined) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value))
      }
    }
  }
  return url
}

function segment(value: string | number): string {
  return encodeURIComponent(String(value))
}

function parseJson(text: string): unknown {
  if (text.trim().length === 0) {
    return undefined
  }
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

function problemFrom(response: Response, body: unknown): { title: string; detail: string | undefined } {
  if (body !== undefined && body !== null && typeof body === 'object' && !Array.isArray(body)) {
    const problem = body as ProblemDetails
    const title =
      typeof problem.title === 'string' && problem.title.length > 0
        ? problem.title
        : (response.statusText || 'Hatch API error')
    const detail = typeof problem.detail === 'string' ? problem.detail : undefined
    return { title, detail }
  }
  return { title: response.statusText || 'Hatch API error', detail: undefined }
}

/**
 * `HatchApi` implementation bound to one caller's API key. Every request sends
 * exactly that key; the key never appears in errors or logs.
 */
export class FetchHatchApi implements HatchApi {
  private readonly baseUrl: string
  private readonly timeoutMs: number
  private readonly apiKey: ApiKey
  private readonly fetchImpl: typeof fetch

  constructor(options: FetchHatchApiOptions) {
    this.baseUrl = options.baseUrl
    this.timeoutMs = options.timeoutMs
    this.apiKey = options.apiKey
    this.fetchImpl = options.fetchImpl ?? fetch
  }

  getCurrentUser(): Promise<JsonObject> {
    return this.requestJson('GET', '/api/iam/me')
  }

  listProjects(): Promise<JsonObject> {
    return this.requestJson('GET', '/api/projects')
  }

  getProject(projectId: string): Promise<JsonObject> {
    return this.requestJson('GET', `/api/projects/${segment(projectId)}`)
  }

  createProject(body: CreateProjectBody): Promise<JsonObject> {
    return this.requestJson('POST', '/api/projects', { body })
  }

  renameProject(projectId: string, name: string): Promise<JsonObject> {
    return this.requestJson('PATCH', `/api/projects/${segment(projectId)}`, { body: { name } })
  }

  updateBuildSettings(projectId: string, body: UpdateBuildSettingsBody): Promise<JsonObject> {
    return this.requestJson('PATCH', `/api/projects/${segment(projectId)}/build-settings`, { body })
  }

  deleteProject(projectId: string): Promise<null> {
    return this.requestEmpty('DELETE', `/api/projects/${segment(projectId)}`)
  }

  listEnvVars(projectId: string): Promise<JsonObject> {
    return this.requestJson('GET', `/api/projects/${segment(projectId)}/env-vars`)
  }

  createEnvVar(projectId: string, body: CreateEnvVarBody): Promise<JsonObject> {
    return this.requestJson('POST', `/api/projects/${segment(projectId)}/env-vars`, { body })
  }

  updateEnvVar(projectId: string, envVarId: string, body: UpdateEnvVarBody): Promise<JsonObject> {
    return this.requestJson('PATCH', `/api/projects/${segment(projectId)}/env-vars/${segment(envVarId)}`, {
      body,
    })
  }

  deleteEnvVar(projectId: string, envVarId: string): Promise<null> {
    return this.requestEmpty('DELETE', `/api/projects/${segment(projectId)}/env-vars/${segment(envVarId)}`)
  }

  deployProject(projectId: string): Promise<JsonObject> {
    return this.requestJson('POST', `/api/projects/${segment(projectId)}/deployments`, { body: {} })
  }

  listDeploymentOverview(): Promise<JsonObject> {
    return this.requestJson('GET', '/api/deployment-overview')
  }

  listProjectDeployments(projectId: string, cursor: DeploymentCursor): Promise<JsonObject> {
    return this.requestJson('GET', `/api/projects/${segment(projectId)}/deployments`, {
      query: {
        limit: cursor.limit,
        beforeId: cursor.beforeId,
        beforeTime: cursor.beforeTime,
      },
    })
  }

  getDeployment(deploymentId: string): Promise<JsonObject> {
    return this.requestJson('GET', `/api/deployments/${segment(deploymentId)}`)
  }

  readDeploymentLogs(
    deploymentId: string,
    buildAttemptId: string,
    query: LogQuery,
  ): Promise<JsonObject> {
    return this.requestJson(
      'GET',
      `/api/deployments/${segment(deploymentId)}/attempts/${segment(buildAttemptId)}/logs`,
      { query: { afterSequence: query.afterSequence, limit: query.limit } },
    )
  }

  getGithubInstallation(): Promise<JsonObject> {
    return this.requestJson('GET', '/api/repositories/installations')
  }

  listRepositories(installationId: number | undefined): Promise<JsonObject> {
    return this.requestJson('GET', '/api/repositories', {
      query: { installationId },
    })
  }

  listRepositoryBranches(repositoryId: number): Promise<JsonObject> {
    return this.requestJson('GET', `/api/repositories/${segment(repositoryId)}/branches`)
  }

  private async requestJson(
    method: string,
    path: string,
    options: RequestOptions = {},
  ): Promise<JsonObject> {
    const body = await this.send(method, path, options)
    if (body === null) {
      throw new HatchApiError(0, `Hatch returned no JSON body for ${method} ${path}`, undefined)
    }
    return body
  }

  private async requestEmpty(method: string, path: string): Promise<null> {
    await this.send(method, path, {})
    return null
  }

  private async send(
    method: string,
    path: string,
    options: RequestOptions,
  ): Promise<JsonObject | null> {
    const url = buildUrl(this.baseUrl, path, options.query)
    const headers: Record<string, string> = {
      Accept: 'application/json',
      Authorization: this.apiKey.authorizationValue(),
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json'
    }
    let response: Response
    try {
      response = await this.fetchImpl(url, {
        method,
        headers,
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: AbortSignal.timeout(this.timeoutMs),
      })
    } catch (error) {
      throw this.toNetworkError(method, path, error)
    }
    const text = await response.text()
    if (!response.ok) {
      const problem = problemFrom(response, parseJson(text))
      throw new HatchApiError(response.status, problem.title, problem.detail)
    }
    if (EMPTY_BODY_STATUSES.has(response.status) && text.trim().length === 0) {
      return null
    }
    const body = parseJson(text)
    if (body === null || body === undefined || typeof body !== 'object' || Array.isArray(body)) {
      throw new HatchApiError(
        0,
        `Hatch returned an unexpected response for ${method} ${path}`,
        undefined,
      )
    }
    return body as JsonObject
  }

  private toNetworkError(method: string, path: string, error: unknown): HatchApiError {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      return new HatchApiError(504, `Hatch API request timed out after ${this.timeoutMs} ms`, `${method} ${path}`)
    }
    const reason = error instanceof Error ? error.message : String(error)
    return new HatchApiError(503, 'Hatch API request failed', `${method} ${path}: ${reason}`)
  }
}
