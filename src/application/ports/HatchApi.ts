import type { ApiKey } from '../../domain/ApiKey.js'

export type JsonObject = { [key: string]: unknown }

export interface CreateProjectBody {
  projectType: 'WEBSITE' | 'MCP'
  name: string
  slug: string
  repositoryId: number
  branch: string
  buildProfile?: 'STATIC' | 'NODE'
  rootDirectory?: string
  buildCommand?: string
  outputDirectory?: string
  startCommand?: string
  internalPort?: number
  endpointPath?: string
  serverTransport?: 'STREAMABLE_HTTP' | 'STDIO'
}

export interface UpdateBuildSettingsBody {
  branch?: string
  automaticDeploymentsEnabled?: boolean
  rootDirectory?: string
  buildCommand?: string
  outputDirectory?: string
  startCommand?: string
  internalPort?: number
  endpointPath?: string
  serverTransport?: 'STREAMABLE_HTTP' | 'STDIO'
}

export interface CreateEnvVarBody {
  key: string
  value: string
  scope: 'BUILD' | 'RUNTIME' | 'BOTH'
  isSecret?: boolean
}

export interface UpdateEnvVarBody {
  value?: string
  scope?: 'BUILD' | 'RUNTIME' | 'BOTH'
  isSecret?: boolean
}

export interface DeploymentCursor {
  limit?: number
  beforeId?: string
  beforeTime?: string
}

export interface LogQuery {
  afterSequence?: number
  limit?: number
}

/**
 * Port to the Hatch HTTP API. One implementation exists per caller API key;
 * every method sends exactly that key. Implementations must never include the
 * key in thrown errors.
 */
export interface HatchApi {
  getCurrentUser(): Promise<JsonObject>
  listProjects(): Promise<JsonObject>
  getProject(projectId: string): Promise<JsonObject>
  createProject(body: CreateProjectBody): Promise<JsonObject>
  renameProject(projectId: string, name: string): Promise<JsonObject>
  updateBuildSettings(projectId: string, body: UpdateBuildSettingsBody): Promise<JsonObject>
  /** Hatch answers 202 with no body. */
  deleteProject(projectId: string): Promise<null>
  listEnvVars(projectId: string): Promise<JsonObject>
  createEnvVar(projectId: string, body: CreateEnvVarBody): Promise<JsonObject>
  updateEnvVar(projectId: string, envVarId: string, body: UpdateEnvVarBody): Promise<JsonObject>
  /** Hatch answers 204 with no body. */
  deleteEnvVar(projectId: string, envVarId: string): Promise<null>
  /** Hatch answers 202 with a JSON body (`deploymentId`, `buildAttemptId`, `status`). */
  deployProject(projectId: string): Promise<JsonObject>
  listDeploymentOverview(): Promise<JsonObject>
  listProjectDeployments(projectId: string, cursor: DeploymentCursor): Promise<JsonObject>
  getDeployment(deploymentId: string): Promise<JsonObject>
  readDeploymentLogs(
    deploymentId: string,
    buildAttemptId: string,
    query: LogQuery,
  ): Promise<JsonObject>
  getGithubInstallation(): Promise<JsonObject>
  listRepositories(installationId: number | undefined): Promise<JsonObject>
  listRepositoryBranches(repositoryId: number): Promise<JsonObject>
}

/** Creates the per-request Hatch API implementation bound to one caller's key. */
export type HatchApiFactory = (apiKey: ApiKey) => HatchApi
