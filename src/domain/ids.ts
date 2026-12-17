/** Branded identifier types. Values are validated plain strings/numbers. */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

declare const brand: unique symbol
type Brand<T, B extends string> = T & { readonly [brand]: B }

export type ProjectId = Brand<string, 'ProjectId'>
export type EnvVarId = Brand<string, 'EnvVarId'>
export type DeploymentId = Brand<string, 'DeploymentId'>
export type BuildAttemptId = Brand<string, 'BuildAttemptId'>
export type RepositoryId = Brand<number, 'RepositoryId'>
export type InstallationId = Brand<number, 'InstallationId'>

export class InvalidIdError extends Error {
  constructor(name: string, reason: string) {
    super(`${name} ${reason}`)
    this.name = 'InvalidIdError'
  }
}

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value)
}

export function projectId(value: string): ProjectId {
  if (!isUuid(value)) throw new InvalidIdError('projectId', 'must be a UUID')
  return value as ProjectId
}

export function envVarId(value: string): EnvVarId {
  if (!isUuid(value)) throw new InvalidIdError('envVarId', 'must be a UUID')
  return value as EnvVarId
}

export function deploymentId(value: string): DeploymentId {
  if (!isUuid(value)) throw new InvalidIdError('deploymentId', 'must be a UUID')
  return value as DeploymentId
}

export function buildAttemptId(value: string): BuildAttemptId {
  if (!isUuid(value)) throw new InvalidIdError('buildAttemptId', 'must be a UUID')
  return value as BuildAttemptId
}

export function repositoryId(value: number): RepositoryId {
  if (!Number.isInteger(value) || value <= 0) {
    throw new InvalidIdError('repositoryId', 'must be a positive integer')
  }
  return value as RepositoryId
}

export function installationId(value: number): InstallationId {
  if (!Number.isInteger(value) || value <= 0) {
    throw new InvalidIdError('installationId', 'must be a positive integer')
  }
  return value as InstallationId
}
