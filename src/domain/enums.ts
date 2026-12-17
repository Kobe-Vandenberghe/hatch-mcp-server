export const PROJECT_TYPES = ['WEBSITE', 'MCP'] as const
export type ProjectType = (typeof PROJECT_TYPES)[number]

export const BUILD_PROFILES = ['STATIC', 'NODE'] as const
export type BuildProfile = (typeof BUILD_PROFILES)[number]

export const ENV_VAR_SCOPES = ['BUILD', 'RUNTIME', 'BOTH'] as const
export type EnvVarScope = (typeof ENV_VAR_SCOPES)[number]

export const MCP_SERVER_TRANSPORTS = ['STREAMABLE_HTTP', 'STDIO'] as const
export type McpServerTransport = (typeof MCP_SERVER_TRANSPORTS)[number]
