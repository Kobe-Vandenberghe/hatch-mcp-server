import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { inspect } from 'node:util'
import { ApiKey, InvalidApiKeyError } from '../../src/domain/ApiKey.js'

const VALID = 'ak_test_key-1_2'

describe('ApiKey', () => {
  it('accepts a valid key', () => {
    const key = ApiKey.create(VALID)
    assert.equal(key.authorizationValue(), `Bearer ${VALID}`)
  })

  it('rejects empty and malformed keys', () => {
    for (const invalid of ['', 'ak_', 'sk_test', 'ak_test key', 'AK_test', 'ak_te$$t']) {
      assert.throws(() => ApiKey.create(invalid), InvalidApiKeyError)
    }
  })

  it('redacts toString, JSON and inspect output', () => {
    const key = ApiKey.create(VALID)
    assert.equal(String(key), '[REDACTED_API_KEY]')
    assert.equal(JSON.stringify({ key }), '{"key":"[REDACTED_API_KEY]"}')
    assert.equal(inspect(key), '[REDACTED_API_KEY]')
    assert.ok(!JSON.stringify({ nested: { key } }).includes(VALID))
    assert.ok(!inspect(key).includes(VALID))
  })
})
