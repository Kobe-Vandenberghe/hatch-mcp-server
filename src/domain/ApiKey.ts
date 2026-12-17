/**
 * Value object for a Hatch personal API key (`ak_` + allowed characters).
 * The raw value is private so it can only leave this class explicitly via
 * `authorizationValue()`. Every implicit string conversion is redacted.
 */
const API_KEY_PATTERN = /^ak_[A-Za-z0-9_-]+$/

const REDACTED = '[REDACTED_API_KEY]'

const inspectSymbol: symbol = Symbol.for('nodejs.util.inspect.custom')

export class InvalidApiKeyError extends Error {
  constructor() {
    super('API key must match ak_ followed by letters, digits, underscores or hyphens')
    this.name = 'InvalidApiKeyError'
  }
}

export class ApiKey {
  private constructor(private readonly value: string) {}

  static create(value: string): ApiKey {
    if (!API_KEY_PATTERN.test(value)) {
      throw new InvalidApiKeyError()
    }
    return new ApiKey(value)
  }

  /** The exact value for the `Authorization` header. The only way to read the key. */
  authorizationValue(): string {
    return `Bearer ${this.value}`
  }

  toString(): string {
    return REDACTED
  }

  toJSON(): string {
    return REDACTED
  }

  [inspectSymbol](): string {
    return REDACTED
  }
}
