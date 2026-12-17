import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { HatchApi } from '../../../application/ports/HatchApi.js'
import { jsonResult } from '../toolResult.js'
import { READ_ONLY, handler } from '../toolSupport.js'

export function registerIamTools(server: McpServer, api: HatchApi): void {
  server.registerTool(
    'hatch_get_current_user',
    {
      title: 'Get current Hatch user',
      description:
        'Returns the Hatch user (id, email, username, role) that owns the API key used for this request.',
      annotations: READ_ONLY,
    },
    handler(async () => jsonResult(await api.getCurrentUser())),
  )
}
