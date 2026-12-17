import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { z } from 'zod'
import type { HatchApi } from '../../../application/ports/HatchApi.js'
import { installationIdSchema, repositoryIdSchema } from '../schemas.js'
import { jsonResult } from '../toolResult.js'
import { READ_ONLY, handler } from '../toolSupport.js'

export function registerRepositoryTools(server: McpServer, api: HatchApi): void {
  server.registerTool(
    'hatch_get_github_installation',
    {
      title: 'Get GitHub App installation',
      description: 'Returns the GitHub App installations connected to the Hatch account.',
      annotations: READ_ONLY,
    },
    handler(async () => jsonResult(await api.getGithubInstallation())),
  )

  server.registerTool(
    'hatch_list_repositories',
    {
      title: 'List GitHub repositories',
      description:
        'Lists the GitHub repositories available to Hatch, optionally filtered by an installation id.',
      annotations: READ_ONLY,
      inputSchema: z.object({ installationId: installationIdSchema.optional() }),
    },
    handler(async (args: { installationId?: number }) =>
      jsonResult(await api.listRepositories(args.installationId)),
    ),
  )

  server.registerTool(
    'hatch_list_repository_branches',
    {
      title: 'List GitHub repository branches',
      description: 'Lists the branches of a GitHub repository known to Hatch.',
      annotations: READ_ONLY,
      inputSchema: z.object({ repositoryId: repositoryIdSchema }),
    },
    handler(async (args: { repositoryId: number }) =>
      jsonResult(await api.listRepositoryBranches(args.repositoryId)),
    ),
  )
}
