import type { CallToolResult, ToolAnnotations } from '@modelcontextprotocol/sdk/types.js'
import { errorResult } from './toolResult.js'

/** Copies only the defined entries of an object, so absent optionals are dropped. */
export function omitUndefined<T extends object>(value: T): Partial<T> {
  const result: Partial<T> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (entry !== undefined) {
      ;(result as Record<string, unknown>)[key] = entry
    }
  }
  return result
}

export const READ_ONLY: ToolAnnotations = { readOnlyHint: true }

export const WRITE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false }

export const IDEMPOTENT_WRITE: ToolAnnotations = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: true,
}

export const DESTRUCTIVE: ToolAnnotations = { readOnlyHint: false, destructiveHint: true }

/**
 * Wraps a tool callback so any thrown error (Hatch API error, network error,
 * timeout) becomes an `isError: true` tool result instead of a transport failure.
 */
export function handler<A>(fn: (args: A) => Promise<CallToolResult>): (args: A) => Promise<CallToolResult> {
  return async (args: A) => {
    try {
      return await fn(args)
    } catch (error) {
      return errorResult(error)
    }
  }
}
