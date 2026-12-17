import { z } from 'zod'
import { BUILD_PROFILES, ENV_VAR_SCOPES, MCP_SERVER_TRANSPORTS, PROJECT_TYPES } from '../../domain/enums.js'
import { buildAttemptId, deploymentId, envVarId, installationId, projectId, repositoryId } from '../../domain/ids.js'

/** Zod schemas shared by the tool input definitions, including conditional rules. */

export const projectIdSchema = z.uuid().transform(projectId)
export const envVarIdSchema = z.uuid().transform(envVarId)
export const deploymentIdSchema = z.uuid().transform(deploymentId)
export const buildAttemptIdSchema = z.uuid().transform(buildAttemptId)
export const repositoryIdSchema = z.number().int().positive().transform(repositoryId)
export const installationIdSchema = z.number().int().positive().transform(installationId)

/** Hatch allows env var values of 1..8192 UTF-8 bytes. */
export const envVarValueSchema = z
  .string()
  .min(1)
  .refine((value) => Buffer.byteLength(value, 'utf8') <= 8192, {
    message: 'value must be at most 8192 UTF-8 bytes',
  })

export const projectTypeSchema = z.enum(PROJECT_TYPES)
export const buildProfileSchema = z.enum(BUILD_PROFILES)
export const envVarScopeSchema = z.enum(ENV_VAR_SCOPES)
export const serverTransportSchema = z.enum(MCP_SERVER_TRANSPORTS)

export const createProjectSchema = z
  .object({
    projectType: projectTypeSchema,
    name: z.string().min(1).max(200),
    slug: z.string().min(1).max(200),
    repositoryId: repositoryIdSchema,
    branch: z.string().min(1).max(200),
    buildProfile: buildProfileSchema.optional(),
    rootDirectory: z.string().max(500).optional(),
    buildCommand: z.string().max(2000).optional(),
    outputDirectory: z.string().max(500).optional(),
    startCommand: z.string().max(2000).optional(),
    internalPort: z.number().int().min(1).max(65535).optional(),
    endpointPath: z.string().max(500).optional(),
    serverTransport: serverTransportSchema.optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.projectType === 'WEBSITE') {
      if (value.buildProfile === undefined) {
        ctx.addIssue({ code: 'custom', message: 'buildProfile is required for WEBSITE projects', path: ['buildProfile'] })
      }
      if (value.endpointPath !== undefined) {
        ctx.addIssue({ code: 'custom', message: 'endpointPath is only allowed for MCP projects', path: ['endpointPath'] })
      }
      if (value.serverTransport !== undefined) {
        ctx.addIssue({ code: 'custom', message: 'serverTransport is only allowed for MCP projects', path: ['serverTransport'] })
      }
    } else {
      if (value.buildProfile !== undefined && value.buildProfile !== 'NODE') {
        ctx.addIssue({ code: 'custom', message: 'MCP projects only support buildProfile NODE', path: ['buildProfile'] })
      }
      if (value.outputDirectory !== undefined) {
        ctx.addIssue({ code: 'custom', message: 'outputDirectory is only allowed for WEBSITE projects', path: ['outputDirectory'] })
      }
    }
  })

export const updateBuildSettingsSchema = z
  .object({
    projectId: projectIdSchema,
    branch: z.string().min(1).max(200).optional(),
    automaticDeploymentsEnabled: z.boolean().optional(),
    rootDirectory: z.string().max(500).optional(),
    buildCommand: z.string().max(2000).optional(),
    outputDirectory: z.string().max(500).optional(),
    startCommand: z.string().max(2000).optional(),
    internalPort: z.number().int().min(1).max(65535).optional(),
    endpointPath: z.string().max(500).optional(),
    serverTransport: serverTransportSchema.optional(),
  })
  .superRefine((value, ctx) => {
    const provided = [
      value.branch,
      value.automaticDeploymentsEnabled,
      value.rootDirectory,
      value.buildCommand,
      value.outputDirectory,
      value.startCommand,
      value.internalPort,
      value.endpointPath,
      value.serverTransport,
    ].some((field) => field !== undefined)
    if (!provided) {
      ctx.addIssue({ code: 'custom', message: 'at least one setting to update must be provided' })
    }
  })

export const listProjectDeploymentsSchema = z
  .object({
    projectId: projectIdSchema,
    limit: z.number().int().min(1).max(100).optional(),
    beforeId: z.uuid().optional(),
    beforeTime: z.iso.datetime().optional(),
  })
  .superRefine((value, ctx) => {
    const hasBeforeId = value.beforeId !== undefined
    const hasBeforeTime = value.beforeTime !== undefined
    if (hasBeforeId !== hasBeforeTime) {
      ctx.addIssue({
        code: 'custom',
        message: 'beforeId and beforeTime must be provided together (cursor pair)',
        path: [hasBeforeId ? 'beforeTime' : 'beforeId'],
      })
    }
  })

export const updateEnvVarSchema = z
  .object({
    projectId: projectIdSchema,
    envVarId: envVarIdSchema,
    value: envVarValueSchema.optional(),
    scope: envVarScopeSchema.optional(),
    isSecret: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    const provided = [value.value, value.scope, value.isSecret].some((field) => field !== undefined)
    if (!provided) {
      ctx.addIssue({ code: 'custom', message: 'at least one of value, scope or isSecret must be provided' })
    }
  })

export const readDeploymentLogsSchema = z.object({
  deploymentId: deploymentIdSchema,
  buildAttemptId: buildAttemptIdSchema,
  afterSequence: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(200).optional(),
})
