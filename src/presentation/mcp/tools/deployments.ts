import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { HatchApi } from '../../../application/ports/HatchApi.js'
import {
  deploymentIdSchema,
  listProjectDeploymentsSchema,
  projectIdSchema,
  readDeploymentLogsSchema,
} from '../schemas.js'
import { jsonResult } from '../toolResult.js'
import { READ_ONLY, WRITE, handler } from '../toolSupport.js'

export function registerDeploymentTools(server: McpServer, api: HatchApi): void {
  server.registerTool(
    'hatch_deploy_project',
    {
      title: 'Deploy Hatch project',
      description:
        'Triggers a new deployment of a Hatch project. Hatch accepts the request (202) and builds asynchronously.',
      annotations: WRITE,
      inputSchema: z.object({ projectId: projectIdSchema }),
    },
    handler(async (args: { projectId: string }) => jsonResult(await api.deployProject(args.projectId))),
  )

  server.registerTool(
    'hatch_list_deployment_overview',
    {
      title: 'List Hatch deployment overview',
      description: 'Returns an overview of recent deployments across all Hatch projects.',
      annotations: READ_ONLY,
    },
    handler(async () => jsonResult(await api.listDeploymentOverview())),
  )

  server.registerTool(
    'hatch_list_project_deployments',
    {
      title: 'List Hatch project deployments',
      description:
        'Lists the deployments of a Hatch project, newest first. '
          + 'Optionally paginated with limit and a cursor (beforeId together with beforeTime).',
      annotations: READ_ONLY,
      inputSchema: listProjectDeploymentsSchema,
    },
    handler(async (args: z.output<typeof listProjectDeploymentsSchema>) => {
      const { projectId, limit, beforeId, beforeTime } = args
      return jsonResult(
        await api.listProjectDeployments(projectId, {
          limit,
          beforeId,
          beforeTime,
        }),
      )
    }),
  )

  server.registerTool(
    'hatch_get_deployment',
    {
      title: 'Get Hatch deployment',
      description: 'Returns a single Hatch deployment by its id.',
      annotations: READ_ONLY,
      inputSchema: z.object({ deploymentId: deploymentIdSchema }),
    },
    handler(async (args: { deploymentId: string }) => jsonResult(await api.getDeployment(args.deploymentId))),
  )

  server.registerTool(
    'hatch_read_deployment_logs',
    {
      title: 'Read Hatch deployment logs',
      description:
        'Reads the build logs of one deployment attempt, optionally starting after a sequence number with a limit.',
      annotations: READ_ONLY,
      inputSchema: readDeploymentLogsSchema,
    },
    handler(async (args: z.output<typeof readDeploymentLogsSchema>) => {
      const { deploymentId, buildAttemptId, afterSequence, limit } = args
      return jsonResult(await api.readDeploymentLogs(deploymentId, buildAttemptId, { afterSequence, limit }))
    }),
  )
}
