import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import type { HatchApi } from '../../application/ports/HatchApi.js'
import { registerDeploymentTools } from './tools/deployments.js'
import { registerEnvVarTools } from './tools/envVars.js'
import { registerIamTools } from './tools/iam.js'
import { registerProjectTools } from './tools/projects.js'
import { registerRepositoryTools } from './tools/repositories.js'

export const SERVER_NAME = 'hatch-mcp-server'
export const SERVER_VERSION = '1.0.0'

/**
 * Builds an `McpServer` that exposes the Hatch API through 19 tools. The
 * `HatchApi` instance carries the caller's API key, so one server exists per
 * authenticated request.
 */
export function createMcpServer(api: HatchApi): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION })
  registerIamTools(server, api)
  registerProjectTools(server, api)
  registerEnvVarTools(server, api)
  registerDeploymentTools(server, api)
  registerRepositoryTools(server, api)
  return server
}
