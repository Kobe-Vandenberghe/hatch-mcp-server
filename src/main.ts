import { loadConfig, type Config } from './infrastructure/config/Config.js'
import { createHttpApp } from './presentation/http/createHttpApp.js'
import { Logger } from './infrastructure/logging/Logger.js'

function createStdoutLogger(config: Config): Logger {
  return new Logger(config.logLevel, (line) => process.stdout.write(`${line}\n`))
}

function main(): void {
  let config: Config
  try {
    config = loadConfig(process.env)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    process.stderr.write(`hatch-mcp-server: cannot start: ${message}\n`)
    process.exit(1)
  }

  const logger = createStdoutLogger(config)
  const server = createHttpApp({ config, logger })

  server.on('error', (error) => {
    logger.error('server error', { error: error.message })
    process.exit(1)
  })

  server.listen(config.port, config.host, () => {
    logger.info('hatch-mcp-server listening', {
      host: config.host,
      port: config.port,
      mcpPath: config.mcpPath,
      hatchApiBaseUrl: config.hatchApiBaseUrl,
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

main()
