import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { redactAkTokens, Logger } from '../../src/infrastructure/logging/Logger.js'

describe('redactAkTokens', () => {
  it('masks ak_ tokens of at least 8 key characters', () => {
    assert.equal(redactAkTokens('failed for key ak_abc123-XYZ_def'), 'failed for key [REDACTED]')
    assert.equal(redactAkTokens('Bearer ak_12345678 ak_99999999'), 'Bearer [REDACTED] [REDACTED]')
  })

  it('leaves short ak_ fragments and ordinary words untouched (F5)', () => {
    assert.equal(redactAkTokens('Bearer ak_1 ak_2'), 'Bearer ak_1 ak_2')
    assert.equal(redactAkTokens('value break_even stays'), 'value break_even stays')
    assert.equal(redactAkTokens('nothing to see'), 'nothing to see')
  })
})

describe('Logger', () => {
  function capture(level: 'debug' | 'info' | 'warn' | 'error'): { lines: string[]; logger: Logger } {
    const lines: string[] = []
    const logger = new Logger(level, (line) => lines.push(line))
    return { lines, logger }
  }

  it('writes JSON lines with time and level', () => {
    const { lines, logger } = capture('info')
    logger.info('hello')
    assert.equal(lines.length, 1)
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    assert.equal(parsed['level'], 'info')
    assert.equal(parsed['message'], 'hello')
    assert.equal(typeof parsed['time'], 'string')
  })

  it('redacts the authorization field and ak_ tokens in fields', () => {
    const { lines, logger } = capture('debug')
    logger.info('call', { authorization: 'Bearer ak_secret123', url: '/x?k=ak_secret123' })
    const parsed = JSON.parse(lines[0] ?? '{}') as Record<string, unknown>
    assert.equal(parsed['authorization'], '[REDACTED]')
    assert.equal(parsed['url'], '/x?k=[REDACTED]')
    assert.ok(!lines[0]?.includes('ak_secret123'))
  })

  it('redacts ak_ tokens in the message itself', () => {
    const { lines, logger } = capture('info')
    logger.error('key ak_leakme-12345678 rejected')
    assert.ok(!lines[0]?.includes('ak_leakme-12345678'))
    assert.ok(lines[0]?.includes('[REDACTED]'))
  })

  it('filters below the configured level', () => {
    const { lines, logger } = capture('warn')
    logger.debug('hidden')
    logger.info('hidden too')
    logger.warn('shown')
    assert.equal(lines.length, 1)
    assert.ok(lines[0]?.includes('shown'))
  })
})
