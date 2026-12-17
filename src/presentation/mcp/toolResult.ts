import type { CallToolResult, TextContent } from '@modelcontextprotocol/sdk/types.js'
import { HatchApiError } from '../../application/HatchApiError.js'
import { redactAkTokens } from '../../domain/redact.js'

function textContent(text: string): TextContent {
  return { type: 'text', text }
}

/** Successful result with the Hatch JSON body as pretty-printed text (+ structuredContent). */
export function jsonResult(body: Record<string, unknown>): CallToolResult {
  return {
    content: [textContent(JSON.stringify(body, null, 2))],
    structuredContent: body,
  }
}

/** Successful result with a short confirmation message (202/204 responses). */
export function messageResult(text: string): CallToolResult {
  return { content: [textContent(text)] }
}

/**
 * Maps any thrown error to an `isError: true` tool result. Error text is the
 * only place redaction runs: successful Hatch payloads are passed through
 * untouched, and errors never contain the caller's API key.
 */
export function errorResult(error: unknown): CallToolResult {
  if (error instanceof HatchApiError) {
    if (error.status === 401) {
      return {
        isError: true,
        content: [
          textContent(
            '401 Unauthorized: the Hatch API key is invalid, expired or revoked. '
              + 'Create a new key in Hatch (Settings → API keys) and update your client.',
          ),
        ],
      }
    }
    const detail = error.detail === undefined ? '' : `: ${error.detail}`
    return {
      isError: true,
      content: [textContent(redactAkTokens(`${error.status} ${error.title}${detail}`))],
    }
  }
  const reason = error instanceof Error ? error.message : String(error)
  return {
    isError: true,
    content: [textContent(`Unexpected server error: ${redactAkTokens(reason)}`)],
  }
}
