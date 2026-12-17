# Hatch MCP server · Plan

## Stack

Aligned with the Hatch API: Node 24, TypeScript (strict, ESM), pnpm, zod 4, `node:test` run with `tsx`. MCP via the official TypeScript SDK (`@modelcontextprotocol/sdk`, current stable release; record the exact version in the README). HTTP server: `node:http` or Express, whichever the SDK's Streamable HTTP transport supports most simply. HTTP client: built-in `fetch`.

## Layout (clean architecture)

Dependencies point inward only: `presentation → application → domain`, `infrastructure → application → domain`. `main.ts` is the only place that wires concrete classes.

```text
src/
  domain/          value objects and enums, no I/O
    ApiKey.ts          validates `ak_` + non-empty, redacts in toString/toJSON/inspect
    ids.ts             ProjectId, DeploymentId, BuildAttemptId, EnvVarId (UUID), RepositoryId, InstallationId (positive int)
    enums.ts           ProjectType (WEBSITE|MCP for create), BuildProfile (STATIC|NODE), EnvVarScope (BUILD|RUNTIME|BOTH), McpServerTransport (STREAMABLE_HTTP|STDIO)
  application/
    ports/HatchApi.ts  interface: one method per endpoint, typed inputs and outputs
    HatchApiError.ts   status, title, detail; message never contains the key
    (use cases only where they add logic; plain pass-through is fine in tool handlers via the port)
  infrastructure/
    config/Config.ts   parses env with zod, fails fast
    http/FetchHatchApi.ts  implements HatchApi for one ApiKey + base URL + timeout; maps problem+json to HatchApiError
    logging/Logger.ts  JSON lines to stdout; redacts `authorization` and any `ak_` token
  presentation/
    mcp/createMcpServer.ts  builds an McpServer for one HatchApi instance and registers tools
    mcp/tools/*.ts          one file per area (projects, envVars, deployments, repositories, iam): zod input schema, annotations, handler
    mcp/toolResult.ts       success → JSON text content (+ structuredContent); HatchApiError → isError result
    http/createHttpApp.ts   /healthz, auth guard, MCP endpoint, origin/host checks
    http/bearerAuth.ts      extracts and validates the bearer key; 401 + WWW-Authenticate
  main.ts            composition root and graceful shutdown (SIGTERM/SIGINT)
tests/               mirrors src/
```

## Request flow

1. Client sends `POST /mcp` with `Authorization: Bearer ak_…`.
2. `bearerAuth` parses the key into `ApiKey` or answers 401 (JSON-RPC error body) before any MCP work.
3. Per request: `new FetchHatchApi(config, apiKey)` → `createMcpServer(hatchApi)` → new stateless `StreamableHTTPServerTransport({ sessionIdGenerator: undefined })` → `server.connect(transport)` → `transport.handleRequest(...)`. Close both when the response closes. No key is stored beyond the request.
4. `GET`/`DELETE` on `/mcp` answer 405 (stateless mode, no SSE session).

## Tool inputs

| Tool | Input |
| --- | --- |
| `hatch_get_current_user`, `hatch_list_projects`, `hatch_list_deployment_overview`, `hatch_get_github_installation` | none |
| `hatch_get_project`, `hatch_delete_project`, `hatch_list_env_vars`, `hatch_deploy_project` | `projectId` uuid |
| `hatch_create_project` | `projectType` WEBSITE\|MCP, `name`, `slug`, `repositoryId` positive int, `branch`; optional `buildProfile` (WEBSITE: required, STATIC\|NODE; MCP: only NODE), `rootDirectory`, `buildCommand`, `outputDirectory` (WEBSITE only), `startCommand`, `internalPort` int, `endpointPath` and `serverTransport` (MCP only). No `envVars` (use the env-var tools). |
| `hatch_rename_project` | `projectId`, `name` |
| `hatch_update_build_settings` | `projectId`, at least one of `branch`, `automaticDeploymentsEnabled` bool, `rootDirectory`, `buildCommand`, `outputDirectory`, `startCommand`, `internalPort`, `endpointPath`, `serverTransport` |
| `hatch_create_env_var` | `projectId`, `key`, `value`, `scope` BUILD\|RUNTIME\|BOTH, optional `isSecret` bool |
| `hatch_update_env_var` | `projectId`, `envVarId` uuid, at least one of `value`, `scope`, `isSecret` |
| `hatch_delete_env_var` | `projectId`, `envVarId` |
| `hatch_list_project_deployments` | `projectId`, optional `limit` 1–100, optional cursor `beforeId` uuid + `beforeTime` ISO datetime (both or neither) |
| `hatch_get_deployment` | `deploymentId` uuid |
| `hatch_read_deployment_logs` | `deploymentId`, `buildAttemptId` uuid, optional `afterSequence` int ≥ 0, `limit` 1–200 |
| `hatch_list_repositories` | optional `installationId` positive int |
| `hatch_list_repository_branches` | `repositoryId` positive int |

Response shapes (Hatch JSON, passed through): `{ projects }`, `{ project }`, `{ envVars }`, `{ envVar }`, `{ repositories }`, `{ branches }`, deploy → `{ deploymentId, buildAttemptId, status }`, deployment page → `{ deployments, pendingAutomatic, deploymentReserved, latestDeploymentId, publication, nextCursor }`, logs → `{ entries, completeness, checkpoint, terminalSequence, nextSequence }`, `/iam/me` → `{ id, email, username, role }`. Delete project → 202 with no body; delete env var → 204. Errors are `application/problem+json` (`title`, `status`, `detail`, optional field).

## Configuration (env vars)

| Var | Default | Meaning |
| --- | --- | --- |
| `HATCH_API_BASE_URL` | required | Hatch origin, e.g. `https://hatch.example.com` (the server appends `/api/...`). Must be `https:` unless the host is `localhost`/`127.0.0.1`. |
| `PORT` | `3000` | Listen port |
| `HOST` | `0.0.0.0` | Listen address |
| `MCP_PATH` | `/mcp` | MCP endpoint path |
| `HATCH_REQUEST_TIMEOUT_MS` | `15000` | Timeout per Hatch call |
| `ALLOWED_ORIGINS` | empty | Comma list; when set, requests with another `Origin` get 403 (DNS-rebinding protection). Requests without `Origin` are allowed. |
| `ALLOWED_HOSTS` | empty | Comma list; when set, other `Host` headers get 403 |
| `LOG_LEVEL` | `info` | `debug`\|`info`\|`warn`\|`error` |

## Tests (`node:test` + `tsx`)

- Domain: `ApiKey` validation and redaction; id validation.
- Config: defaults, required base URL, https rule.
- `FetchHatchApi` against a fake fetch: method, URL, query, JSON body, `Authorization` header per endpoint; problem+json and network/timeout errors → `HatchApiError` without the key.
- Tools: every tool registered with the right annotations (destructive set is exactly the two delete tools); invalid input makes no Hatch call.
- HTTP end-to-end: start the app on port 0 with a fake Hatch (local `node:http` server); use the SDK `Client` + `StreamableHTTPClientTransport` to list tools and call `hatch_list_projects` and `hatch_delete_project`; assert the fake saw the caller's key; two clients with different keys never mix; missing key → 401; `/healthz` → 200; captured logs contain no `ak_`.

## Delivery

- `Dockerfile`: multi-stage, `node:24-alpine`, pnpm via corepack, `pnpm install --frozen-lockfile`, build, prod deps only, non-root user, `EXPOSE 3000`, `HEALTHCHECK` on `/healthz`.
- `.dockerignore`, `.env.example` (placeholders only), `.gitignore`.
- `README.md`: what it is, tool list, configuration, local run, Docker run, hosting behind TLS (Traefik/Caddy example), connecting clients (Claude Code `claude mcp add --transport http hatch https://…/mcp --header "Authorization: Bearer ak_…"`, a generic `mcp.json` entry), security notes (keys have full owner rights; revoke in Hatch settings; revocation takes up to 60 s).
- Scripts: `build`, `typecheck`, `test`, `start`, `dev`.
