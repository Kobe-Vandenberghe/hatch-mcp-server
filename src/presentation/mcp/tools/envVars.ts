import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { CreateEnvVarBody, HatchApi, UpdateEnvVarBody } from '../../../application/ports/HatchApi.js'
import { envVarIdSchema, envVarScopeSchema, projectIdSchema, updateEnvVarSchema } from '../schemas.js'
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

export function registerEnvVarTools(server: McpServer, api: HatchApi): void {
  server.registerTool(
    'hatch_list_env_vars',
    {
      title: 'List Hatch environment variables',
      description: 'Lists the environment variables of a Hatch project.',
      annotations: READ_ONLY,
      inputSchema: z.object({ projectId: projectIdSchema }),
    },
    handler(async (args: { projectId: string }) => jsonResult(await api.listEnvVars(args.projectId))),
  )

  server.registerTool(
    'hatch_create_env_var',
    {
      title: 'Create Hatch environment variable',
      description:
        'Creates an environment variable on a Hatch project with a scope (BUILD, RUNTIME or BOTH).',
      annotations: WRITE,
      inputSchema: z.object({
        projectId: projectIdSchema,
        key: z.string().min(1).max(200),
        value: z.string().max(5000),
        scope: envVarScopeSchema,
        isSecret: z.boolean().optional(),
      }),
    },
    handler(async (args: { projectId: string; key: string; value: string; scope: 'BUILD' | 'RUNTIME' | 'BOTH'; isSecret?: boolean }) => {
      const { projectId, ...rest } = args
      const body: CreateEnvVarBody = rest
      return jsonResult(await api.createEnvVar(projectId, body))
    }),
  )

  server.registerTool(
    'hatch_update_env_var',
    {
      title: 'Update Hatch environment variable',
      description:
        'Updates an environment variable of a Hatch project. At least one of value, scope or isSecret must be provided.',
      annotations: IDEMPOTENT_WRITE,
      inputSchema: updateEnvVarSchema,
    },
    handler(async (args: z.output<typeof updateEnvVarSchema>) => {
      const { projectId, envVarId, ...rest } = args
      const body = omitUndefined(rest) as UpdateEnvVarBody
      return jsonResult(await api.updateEnvVar(projectId, envVarId, body))
    }),
  )

  server.registerTool(
    'hatch_delete_env_var',
    {
      title: 'Delete Hatch environment variable',
      description:
        'DESTRUCTIVE: permanently deletes an environment variable from a Hatch project. This cannot be undone.',
      annotations: DESTRUCTIVE,
      inputSchema: z.object({ projectId: projectIdSchema, envVarId: envVarIdSchema }),
    },
    handler(async (args: { projectId: string; envVarId: string }) => {
      await api.deleteEnvVar(args.projectId, args.envVarId)
      return messageResult('Environment variable deleted (204).')
    }),
  )
}
