import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js'
import type {
  CreateEnvVarBody,
  CreateProjectBody,
  DeploymentCursor,
  HatchApi,
  LogQuery,
  UpdateBuildSettingsBody,
  UpdateEnvVarBody,
} from '../../src/application/ports/HatchApi.js'
import type { JsonObject } from '../../src/application/ports/HatchApi.js'
import { createMcpServer } from '../../src/presentation/mcp/createMcpServer.js'

const UUID = '123e4567-e89b-12d3-a456-426614174000'

const EXPECTED_TOOLS = [
  'hatch_get_current_user',
  'hatch_list_projects',
  'hatch_get_project',
  'hatch_create_project',
  'hatch_rename_project',
  'hatch_update_build_settings',
  'hatch_delete_project',
  'hatch_list_env_vars',
  'hatch_create_env_var',
  'hatch_update_env_var',
  'hatch_delete_env_var',
  'hatch_deploy_project',
  'hatch_list_deployment_overview',
  'hatch_list_project_deployments',
  'hatch_get_deployment',
  'hatch_read_deployment_logs',
  'hatch_get_github_installation',
  'hatch_list_repositories',
  'hatch_list_repository_branches',
]

const EXPECTED_READ_ONLY = new Set([
  'hatch_get_current_user',
  'hatch_list_projects',
  'hatch_get_project',
  'hatch_list_env_vars',
  'hatch_list_deployment_overview',
  'hatch_list_project_deployments',
  'hatch_get_deployment',
  'hatch_read_deployment_logs',
  'hatch_get_github_installation',
  'hatch_list_repositories',
  'hatch_list_repository_branches',
])

const EXPECTED_DESTRUCTIVE = new Set(['hatch_delete_project', 'hatch_delete_env_var'])

const EXPECTED_IDEMPOTENT = new Set([
  'hatch_rename_project',
  'hatch_update_build_settings',
  'hatch_update_env_var',
])

class FakeHatchApi implements HatchApi {
  readonly calls: { endpoint: string; args: unknown[] }[] = []

  async getCurrentUser(): Promise<JsonObject> {
    return this.record('getCurrentUser')
  }

  async listProjects(): Promise<JsonObject> {
    return this.record('listProjects')
  }

  async getProject(projectId: string): Promise<JsonObject> {
    return this.record('getProject', projectId)
  }

  async createProject(body: CreateProjectBody): Promise<JsonObject> {
    return this.record('createProject', body)
  }

  async renameProject(projectId: string, name: string): Promise<JsonObject> {
    return this.record('renameProject', projectId, name)
  }

  async updateBuildSettings(projectId: string, body: UpdateBuildSettingsBody): Promise<JsonObject> {
    return this.record('updateBuildSettings', projectId, body)
  }

  async deleteProject(projectId: string): Promise<null> {
    return this.recordNull('deleteProject', projectId)
  }

  async listEnvVars(projectId: string): Promise<JsonObject> {
    return this.record('listEnvVars', projectId)
  }

  async createEnvVar(projectId: string, body: CreateEnvVarBody): Promise<JsonObject> {
    return this.record('createEnvVar', projectId, body)
  }

  async updateEnvVar(projectId: string, envVarId: string, body: UpdateEnvVarBody): Promise<JsonObject> {
    return this.record('updateEnvVar', projectId, envVarId, body)
  }

  async deleteEnvVar(projectId: string, envVarId: string): Promise<null> {
    return this.recordNull('deleteEnvVar', projectId, envVarId)
  }

  async deployProject(projectId: string): Promise<JsonObject> {
    return this.record('deployProject', projectId)
  }

  async listDeploymentOverview(): Promise<JsonObject> {
    return this.record('listDeploymentOverview')
  }

  async listProjectDeployments(projectId: string, cursor: DeploymentCursor): Promise<JsonObject> {
    return this.record('listProjectDeployments', projectId, cursor)
  }

  async getDeployment(deploymentId: string): Promise<JsonObject> {
    return this.record('getDeployment', deploymentId)
  }

  async readDeploymentLogs(
    deploymentId: string,
    buildAttemptId: string,
    query: LogQuery,
  ): Promise<JsonObject> {
    return this.record('readDeploymentLogs', deploymentId, buildAttemptId, query)
  }

  async getGithubInstallation(): Promise<JsonObject> {
    return this.record('getGithubInstallation')
  }

  async listRepositories(installationId: number | undefined): Promise<JsonObject> {
    return this.record('listRepositories', installationId)
  }

  async listRepositoryBranches(repositoryId: number): Promise<JsonObject> {
    return this.record('listRepositoryBranches', repositoryId)
  }

  private record(endpoint: string, ...args: unknown[]): JsonObject {
    this.calls.push({ endpoint, args })
    return { ok: endpoint }
  }

  private recordNull(endpoint: string, ...args: unknown[]): null {
    this.calls.push({ endpoint, args })
    return null
  }
}

async function connectClient(api: HatchApi): Promise<Client> {
  const server = createMcpServer(api)
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair()
  const client = new Client({ name: 'test-client', version: '1.0.0' })
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)])
  return client
}

async function call(client: Client, name: string, args?: Record<string, unknown>): Promise<CallToolResult> {
  return (await client.callTool({ name, arguments: args })) as CallToolResult
}

describe('tool registration', () => {
  it('registers exactly the 19 tools from the spec', async () => {
    const client = await connectClient(new FakeHatchApi())
    const { tools } = await client.listTools()
    assert.equal(tools.length, 19)
    assert.deepEqual(
      tools.map((tool: Tool) => tool.name).sort(),
      [...EXPECTED_TOOLS].sort(),
    )
  })

  it('gives every tool a title, description and annotations with the right hints (AC7)', async () => {
    const client = await connectClient(new FakeHatchApi())
    const { tools } = await client.listTools()
    for (const tool of tools) {
      assert.ok(tool.title, `${tool.name} must have a title`)
      assert.ok(tool.description, `${tool.name} must have a description`)
      assert.ok(tool.annotations, `${tool.name} must have annotations`)
      if (EXPECTED_DESTRUCTIVE.has(tool.name)) {
        assert.equal(tool.annotations.destructiveHint, true, tool.name)
        assert.equal(tool.annotations.readOnlyHint, false, tool.name)
        assert.ok(tool.description.startsWith('DESTRUCTIVE:'), `${tool.name} description must start with DESTRUCTIVE:`)
      } else if (EXPECTED_READ_ONLY.has(tool.name)) {
        assert.equal(tool.annotations.readOnlyHint, true, tool.name)
        assert.notEqual(tool.annotations.destructiveHint, true, tool.name)
      } else {
        assert.equal(tool.annotations.readOnlyHint, false, tool.name)
        assert.equal(tool.annotations.destructiveHint, false, tool.name)
      }
      if (EXPECTED_IDEMPOTENT.has(tool.name)) {
        assert.equal(tool.annotations.idempotentHint, true, tool.name)
      }
    }
    const destructive = tools.filter((tool: Tool) => tool.annotations?.destructiveHint === true).map((tool: Tool) => tool.name)
    assert.deepEqual(destructive.sort(), [...EXPECTED_DESTRUCTIVE].sort())
  })
})

describe('tool input validation (AC5)', () => {
  const cases: { name: string; tool: string; args?: Record<string, unknown> }[] = [
    { name: 'invalid projectId uuid', tool: 'hatch_get_project', args: { projectId: 'not-a-uuid' } },
    { name: 'WEBSITE without buildProfile', tool: 'hatch_create_project', args: { projectType: 'WEBSITE', name: 'n', slug: 's', repositoryId: 1, branch: 'main' } },
    { name: 'MCP with WEBSITE-only field', tool: 'hatch_create_project', args: { projectType: 'MCP', name: 'n', slug: 's', repositoryId: 1, branch: 'main', outputDirectory: 'dist' } },
    { name: 'MCP with STATIC profile', tool: 'hatch_create_project', args: { projectType: 'MCP', name: 'n', slug: 's', repositoryId: 1, branch: 'main', buildProfile: 'STATIC' } },
    { name: 'invalid repositoryId', tool: 'hatch_create_project', args: { projectType: 'WEBSITE', name: 'n', slug: 's', repositoryId: 0, branch: 'main', buildProfile: 'NODE' } },
    { name: 'missing name', tool: 'hatch_create_project', args: { projectType: 'WEBSITE', slug: 's', repositoryId: 1, branch: 'main', buildProfile: 'NODE' } },
    { name: 'update settings without any field', tool: 'hatch_update_build_settings', args: { projectId: UUID } },
    { name: 'cursor pair with beforeId only', tool: 'hatch_list_project_deployments', args: { projectId: UUID, beforeId: UUID } },
    { name: 'limit out of range', tool: 'hatch_list_project_deployments', args: { projectId: UUID, limit: 101 } },
    { name: 'read logs with negative afterSequence', tool: 'hatch_read_deployment_logs', args: { deploymentId: UUID, buildAttemptId: UUID, afterSequence: -1 } },
    { name: 'read logs with oversized limit', tool: 'hatch_read_deployment_logs', args: { deploymentId: UUID, buildAttemptId: UUID, limit: 201 } },
    { name: 'invalid env var scope', tool: 'hatch_create_env_var', args: { projectId: UUID, key: 'K', value: 'v', scope: 'ALL' } },
    { name: 'update env var without any field', tool: 'hatch_update_env_var', args: { projectId: UUID, envVarId: UUID } },
    { name: 'invalid installationId', tool: 'hatch_list_repositories', args: { installationId: -5 } },
    { name: 'extra envVars on create project is rejected', tool: 'hatch_create_project', args: { projectType: 'WEBSITE', name: 'n', slug: 's', repositoryId: 1, branch: 'main', buildProfile: 'NODE', envVars: [{ key: 'A', value: 'B' }] } },
  ]

  for (const testCase of cases) {
    it(`rejects ${testCase.name} with no Hatch call`, async () => {
      const api = new FakeHatchApi()
      const client = await connectClient(api)
      const result = await call(client, testCase.tool, testCase.args)
      assert.equal(result.isError, true, `expected isError for ${testCase.name}`)
      assert.equal(api.calls.length, 0)
    })
  }
})

describe('tool handlers', () => {
  it('passes validated input to the API and returns pretty JSON', async () => {
    const api = new FakeHatchApi()
    const client = await connectClient(api)
    const result = await call(client, 'hatch_get_project', { projectId: UUID })
    assert.equal(result.isError, undefined)
    assert.equal(api.calls.length, 1)
    assert.deepEqual(api.calls[0], { endpoint: 'getProject', args: [UUID] })
    assert.ok(typeof result.content[0] === 'object' && result.content[0].type === 'text')
    const text = result.content[0].type === 'text' ? result.content[0].text : ''
    assert.deepEqual(JSON.parse(text), { ok: 'getProject' })
    assert.deepEqual(result.structuredContent, { ok: 'getProject' })
  })

  it('returns a confirmation message for deleteProject (202)', async () => {
    const api = new FakeHatchApi()
    const client = await connectClient(api)
    const result = await call(client, 'hatch_delete_project', { projectId: UUID })
    assert.equal(result.isError, undefined)
    assert.deepEqual(api.calls[0], { endpoint: 'deleteProject', args: [UUID] })
    const text = result.content[0]?.type === 'text' ? result.content[0].text : ''
    assert.match(text, /202/)
  })

  it('maps a Hatch 401 to a tool error explaining the key state (AC6)', async () => {
    const { HatchApiError } = await import('../../src/application/HatchApiError.js')
    const api = new FakeHatchApi()
    api.getProject = () => {
      throw new HatchApiError(401, 'Unauthorized', undefined)
    }
    const client = await connectClient(api)
    const result = await call(client, 'hatch_get_project', { projectId: UUID })
    assert.equal(result.isError, true)
    const text = result.content[0]?.type === 'text' ? result.content[0].text : ''
    assert.match(text, /invalid, expired or revoked/)
  })
})
