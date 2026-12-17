import { loadConfig } from './infrastructure/config/Config.js'
import { FetchHatchApi } from './infrastructure/http/FetchHatchApi.js'
import { Logger } from './infrastructure/logging/Logger.js'
import { createHttpApp } from './presentation/http/createHttpApp.js'

function main(): void {
  const config = loadConfigOrExit()
  const logger = new Logger(config.logLevel, (line) => process.stdout.write(`${line}\n`))
  const server = createHttpApp({
    settings: {
      mcpPath: config.mcpPath,
      maxBodyBytes: config.maxBodyBytes,
      allowedOrigins: config.allowedOrigins,
      allowedHosts: config.allowedHosts,
    },
    logger,
    hatchApiFactory: (apiKey) =>
      new FetchHatchApi({
        baseUrl: config.hatchApiBaseUrl,
        timeoutMs: config.hatchRequestTimeoutMs,
        apiKey,
      }),
  })

  server.on('error', (error) => {
    logger.error('server error', { error: error.message })
    process.exit(1)
  })

  server.listen(config.port, config.host, () => {
    logger.info('hatch-mcp-server listening', {
      host: config.host,
      port: config.port,
      mcpPath: config.mcpPath,
      origin: new URL(config.hatchApiBaseUrl).origin,
    })
  })

  let shuttingDown = false
  const shutdown = (signal: string): void => {
    if (shuttingDown) {
      return
    }
    shuttingDown = true
    logger.info('shutting down', { signal })
    server.closeIdleConnections()
    server.close(() => {
      logger.info('stopped')
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 10_000).unref()
  }

  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

function loadConfigOrExit(): ReturnType<typeof loadConfig> {
  try {
    return loadConfig(process.env)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`hatch-mcp-server: cannot start: ${message}\n`)
    process.exit(1)
  }
}

main()
