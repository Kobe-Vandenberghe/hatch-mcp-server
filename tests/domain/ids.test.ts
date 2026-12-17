import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  InvalidIdError,
  buildAttemptId,
  deploymentId,
  envVarId,
  installationId,
  isUuid,
  projectId,
  repositoryId,
} from '../../src/domain/ids.js'

const UUID = '123e4567-e89b-12d3-a456-426614174000'

describe('ids', () => {
  it('accepts valid UUIDs for project, env var, deployment and build attempt ids', () => {
    assert.equal(projectId(UUID), UUID)
    assert.equal(envVarId(UUID), UUID)
    assert.equal(deploymentId(UUID), UUID)
    assert.equal(buildAttemptId(UUID), UUID)
    assert.equal(isUuid(UUID), true)
    assert.equal(isUuid('nope'), false)
  })

  it('accepts case-insensitive UUIDs and uppercase forms', () => {
    assert.equal(isUuid(UUID.toUpperCase()), true)
  })

  it('rejects non-UUID strings', () => {
    for (const invalid of ['', 'abc', '123e4567-e89b-12d3-a456-42661417400', `${UUID}-extra`]) {
      assert.throws(() => projectId(invalid), InvalidIdError)
      assert.throws(() => deploymentId(invalid), InvalidIdError)
    }
  })

  it('accepts positive integer repository and installation ids', () => {
    assert.equal(repositoryId(1), 1)
    assert.equal(repositoryId(987654), 987654)
    assert.equal(installationId(42), 42)
  })

  it('rejects non-positive or fractional repository and installation ids', () => {
    for (const invalid of [0, -1, 1.5, Number.NaN]) {
      assert.throws(() => repositoryId(invalid), InvalidIdError)
      assert.throws(() => installationId(invalid), InvalidIdError)
    }
  })
})
