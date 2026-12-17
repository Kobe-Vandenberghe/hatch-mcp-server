/**
 * Error raised for any failed Hatch API call (HTTP error status, network
 * failure or timeout). The message never contains the caller's API key.
 */
export class HatchApiError extends Error {
  constructor(
    readonly status: number,
    readonly title: string,
    readonly detail: string | undefined,
  ) {
    super(status >= 400 ? `${status} ${title}` : `${title}${detail ? `: ${detail}` : ''}`)
    this.name = 'HatchApiError'
  }
}
