import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ConfigError, loadConfig } from '../../src/infrastructure/config/Config.js'

describe('loadConfig', () => {
  it('applies defaults for optional variables', () => {
    const config = loadConfig({ HATCH_API_BASE_URL: 'https://hatch.example.com' })
    assert.equal(config.port, 3000)
    assert.equal(config.host, '0.0.0.0')
    assert.equal(config.mcpPath, '/mcp')
    assert.equal(config.hatchRequestTimeoutMs, 15000)
    assert.deepEqual(config.allowedOrigins, [])
    assert.deepEqual(config.allowedHosts, [])
    assert.equal(config.logLevel, 'info')
  })

  it('parses provided values including csv lists', () => {
    const config = loadConfig({
      HATCH_API_BASE_URL: 'https://hatch.example.com',
      PORT: '8080',
      HOST: '127.0.0.1',
      MCP_PATH: '/mcp/hatch',
      HATCH_REQUEST_TIMEOUT_MS: '5000',
      ALLOWED_ORIGINS: 'https://a.example.com, https://b.example.com',
      ALLOWED_HOSTS: 'hatch.example.com',
      LOG_LEVEL: 'debug',
    })
    assert.equal(config.port, 8080)
    assert.equal(config.host, '127.0.0.1')
    assert.equal(config.mcpPath, '/mcp/hatch')
    assert.equal(config.hatchRequestTimeoutMs, 5000)
    assert.deepEqual(config.allowedOrigins, ['https://a.example.com', 'https://b.example.com'])
    assert.deepEqual(config.allowedHosts, ['hatch.example.com'])
    assert.equal(config.logLevel, 'debug')
  })

  it('fails fast when HATCH_API_BASE_URL is missing', () => {
    assert.throws(() => loadConfig({}), (error: unknown) => {
      assert.ok(error instanceof ConfigError)
      assert.match(error.message, /HATCH_API_BASE_URL/)
      return true
    })
  })

  it('fails fast when HATCH_API_BASE_URL is not a URL', () => {
    assert.throws(() => loadConfig({ HATCH_API_BASE_URL: 'not-a-url' }), ConfigError)
  })

  it('rejects http:// for non-local hosts (AC9)', () => {
    assert.throws(
      () => loadConfig({ HATCH_API_BASE_URL: 'http://hatch.example.com' }),
      (error: unknown) => {
        assert.ok(error instanceof ConfigError)
        assert.match(error.message, /https:/)
        return true
      },
    )
  })

  it('allows http:// for localhost and 127.0.0.1', () => {
    assert.equal(loadConfig({ HATCH_API_BASE_URL: 'http://localhost:9000' }).hatchApiBaseUrl, 'http://localhost:9000')
    assert.equal(loadConfig({ HATCH_API_BASE_URL: 'http://127.0.0.1' }).hatchApiBaseUrl, 'http://127.0.0.1')
  })

  it('rejects invalid ports and log levels', () => {
    assert.throws(
      () => loadConfig({ HATCH_API_BASE_URL: 'https://hatch.example.com', PORT: '-1' }),
      ConfigError,
    )
    assert.throws(
      () => loadConfig({ HATCH_API_BASE_URL: 'https://hatch.example.com', LOG_LEVEL: 'verbose' }),
      ConfigError,
    )
  })
})
