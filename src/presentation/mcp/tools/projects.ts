import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { CreateProjectBody, HatchApi, UpdateBuildSettingsBody } from '../../../application/ports/HatchApi.js'
import { createProjectSchema, projectIdSchema, updateBuildSettingsSchema } from '../schemas.js'
import { jsonResult, messageResult } from '../toolResult.js'
import { DESTRUCTIVE, IDEMPOTENT_WRITE, READ_ONLY, WRITE, handler } from '../toolSupport.js'

function omitUndefined<T extends object>(value: T): Partial<T> {
  const result: Partial<T> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) {
      ;(result as Record<string, unknown>)[key] = entry
    }
  }
  return result
}

export function registerProjectTools(server: McpServer, api: HatchApi): void {
  server.registerTool(
    'hatch_list_projects',
    {
      title: 'List Hatch projects',
      description: 'Lists all Hatch projects owned by the user.',
      annotations: READ_ONLY,
    },
    handler(async () => jsonResult(await api.listProjects())),
  )

  server.registerTool(
    'hatch_get_project',
    {
      title: 'Get Hatch project',
      description: 'Returns a single Hatch project by its id.',
      annotations: READ_ONLY,
      inputSchema: z.object({ projectId: projectIdSchema }),
    },
    handler(async (args: { projectId: string }) => jsonResult(await api.getProject(args.projectId))),
  )

  server.registerTool(
    'hatch_create_project',
    {
      title: 'Create Hatch project',
      description:
        'Creates a Hatch project (WEBSITE or MCP) connected to a GitHub repository. '
          + 'WEBSITE projects require buildProfile (STATIC or NODE); MCP projects only support NODE '
          + 'and only MCP-specific fields (endpointPath, serverTransport). '
          + 'Environment variables cannot be set here; use the env-var tools afterwards.',
      annotations: WRITE,
      inputSchema: createProjectSchema,
    },
    handler(async (args: z.output<typeof createProjectSchema>) => {
      const body = omitUndefined(args) as unknown as CreateProjectBody
      return jsonResult(await api.createProject(body))
    }),
  )

  server.registerTool(
    'hatch_rename_project',
    {
      title: 'Rename Hatch project',
      description: 'Renames an existing Hatch project.',
      annotations: IDEMPOTENT_WRITE,
      inputSchema: z.object({
        projectId: projectIdSchema,
        name: z.string().min(1).max(200),
      }),
    },
    handler(async (args: { projectId: string; name: string }) =>
      jsonResult(await api.renameProject(args.projectId, args.name)),
    ),
  )

  server.registerTool(
    'hatch_update_build_settings',
    {
      title: 'Update Hatch build settings',
      description:
        'Updates build and deployment settings of a Hatch project. '
          + 'At least one setting (branch, automaticDeploymentsEnabled, rootDirectory, buildCommand, '
          + 'outputDirectory, startCommand, internalPort, endpointPath, serverTransport) must be provided.',
      annotations: IDEMPOTENT_WRITE,
      inputSchema: updateBuildSettingsSchema,
    },
    handler(async (args: z.output<typeof updateBuildSettingsSchema>) => {
      const { projectId, ...settings } = args
      return jsonResult(await api.updateBuildSettings(projectId, omitUndefined(settings) as UpdateBuildSettingsBody))
    }),
  )

  server.registerTool(
    'hatch_delete_project',
    {
      title: 'Delete Hatch project',
      description:
        'DESTRUCTIVE: permanently deletes a Hatch project together with its deployments and environment variables. This cannot be undone.',
      annotations: DESTRUCTIVE,
      inputSchema: z.object({ projectId: projectIdSchema }),
    },
    handler(async (args: { projectId: string }) => {
      await api.deleteProject(args.projectId)
      return messageResult('Project deletion accepted by Hatch (202).')
    }),
  )
}
