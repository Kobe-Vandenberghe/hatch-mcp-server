# Hatch MCP server

A standalone MCP server (Streamable HTTP) that exposes the [Hatch](https://hatch.example.com)
hosting platform's REST API as MCP tools. It speaks the Model Context Protocol over HTTP and calls
the Hatch API over HTTPS **with the caller's own personal API key** — the server holds no key of
its own and never touches the Hatch database.

- Transport: MCP Streamable HTTP, stateless (no session state on the server), so any replica can serve any request.
- Auth: `Authorization: Bearer ak_…` on the MCP path; `/healthz` is public.
- MCP SDK: `@modelcontextprotocol/sdk` 1.32.2, Node 24, TypeScript (strict, ESM), zod 4.

## Tool list (19)

| Tool | Hatch endpoint | Notes |
| --- | --- | --- |
| `hatch_get_current_user` | `GET /api/iam/me` | read |
| `hatch_list_projects` | `GET /api/projects` | read |
| `hatch_get_project` | `GET /api/projects/{projectId}` | read |
| `hatch_create_project` | `POST /api/projects` | write (WEBSITE or MCP) |
| `hatch_rename_project` | `PATCH /api/projects/{projectId}` | write, idempotent |
| `hatch_update_build_settings` | `PATCH /api/projects/{projectId}/build-settings` | write, idempotent |
| `hatch_delete_project` | `DELETE /api/projects/{projectId}` | **DESTRUCTIVE** (202) |
| `hatch_list_env_vars` | `GET /api/projects/{projectId}/env-vars` | read |
| `hatch_create_env_var` | `POST /api/projects/{projectId}/env-vars` | write |
| `hatch_update_env_var` | `PATCH /api/projects/{projectId}/env-vars/{envVarId}` | write, idempotent |
| `hatch_delete_env_var` | `DELETE /api/projects/{projectId}/env-vars/{envVarId}` | **DESTRUCTIVE** (204) |
| `hatch_deploy_project` | `POST /api/projects/{projectId}/deployments` | write (202) |
| `hatch_list_deployment_overview` | `GET /api/deployment-overview` | read |
| `hatch_list_project_deployments` | `GET /api/projects/{projectId}/deployments` | read, cursor pagination |
| `hatch_get_deployment` | `GET /api/deployments/{deploymentId}` | read |
| `hatch_read_deployment_logs` | `GET /api/deployments/{deploymentId}/attempts/{buildAttemptId}/logs` | read |
| `hatch_get_github_installation` | `GET /api/repositories/installations` | read |
| `hatch_list_repositories` | `GET /api/repositories` | read |
| `hatch_list_repository_branches` | `GET /api/repositories/{repositoryId}/branches` | read |

Annotations: read tools carry `readOnlyHint: true`; the two delete tools carry
`destructiveHint: true` and their descriptions start with `DESTRUCTIVE:`; the PATCH tools carry
`idempotentHint: true`; all other writes are plain writes. Clients should ask the user before
calling the destructive tools.

Not exposed on purpose (see spec business rules BR3–BR6): API key management (Hatch answers 403
for API-key callers), GitHub App installation flows, webhooks and log event streams, creating
AGENT projects (that would push a Telegram bot token and an OpenRouter key through the model's
context), and "stop deployment" (Hatch has no such endpoint).

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `HATCH_API_BASE_URL` | *(required)* | Hatch origin, e.g. `https://hatch.example.com`; the server appends `/api/...`. Must be `https:` unless the host is `localhost`/`127.0.0.1`. |
| `PORT` | `3000` | Listen port (`0` picks an ephemeral port). |
| `HOST` | `0.0.0.0` | Listen address. |
| `MCP_PATH` | `/mcp` | Path of the MCP endpoint. |
| `HATCH_REQUEST_TIMEOUT_MS` | `15000` | Timeout per Hatch call. |
| `MAX_BODY_BYTES` | `1048576` | Maximum accepted MCP request body size in bytes; larger bodies get 413. |
| `ALLOWED_ORIGINS` | *(empty)* | Comma list; requests with another `Origin` get 403. Requests without `Origin` are allowed. |
| `ALLOWED_HOSTS` | *(empty)* | Comma list; other `Host` headers get 403. |
| `LOG_LEVEL` | `info` | `debug` \| `info` \| `warn` \| `error`. |

The server refuses to start when `HATCH_API_BASE_URL` is missing or invalid. Logs are JSON lines
on stdout; the `authorization` field and any `ak_…` token are redacted.

## Local run

```sh
pnpm install
cp .env.example .env          # fill in HATCH_API_BASE_URL (placeholders only, no secrets here)
pnpm dev                      # or: pnpm build && pnpm start
```

Scripts: `build`, `typecheck`, `test`, `start`, `dev`.

## Docker

```sh
docker build -t hatch-mcp-server:local .
docker run --rm -p 3000:3000 \
  -e HATCH_API_BASE_URL=https://hatch.example.com \
  hatch-mcp-server:local
```

The image is multi-stage (`node:24-alpine`), runs as the non-root `node` user and ships a
`HEALTHCHECK` on `/healthz`.

## Hosting behind a TLS reverse proxy

The service listens on plain HTTP inside its network; TLS terminates at the reverse proxy.
**Only expose the MCP endpoint over HTTPS** — the Hatch API key travels in a header. The server
is stateless (no MCP sessions), so you can scale it horizontally behind any load balancer.

Caddy example:

```caddy
mcp.hatch.example.com {
    reverse_proxy hatch-mcp-server:3000
}
```

Traefik example (docker provider):

```yaml
labels:
  - "traefik.enable=true"
  - "traefik.http.routers.hatch-mcp.rule=Host(`mcp.hatch.example.com`)"
  - "traefik.http.routers.hatch-mcp.entrypoints=websecure"
  - "traefik.http.routers.hatch-mcp.tls.certresolver=le"
  - "traefik.http.services.hatch-mcp.loadbalancer.server.port=3000"
```

## Connecting clients

Claude Code:

```sh
claude mcp add --transport http hatch https://mcp.hatch.example.com/mcp \
  --header "Authorization: Bearer ak_your-hatch-api-key"
```

Generic JSON client config (e.g. `mcp.json`):

```json
{
  "mcpServers": {
    "hatch": {
      "type": "http",
      "url": "https://mcp.hatch.example.com/mcp",
      "headers": {
        "Authorization": "Bearer ak_your-hatch-api-key"
      }
    }
  }
}
```

## Security notes

- A Hatch API key carries **all rights of its owner** — Hatch has no key scopes — so the server
  cannot narrow what a key may do. Tool annotations and your client's confirmation prompts are
  the only guard rails.
- Create and revoke keys in Hatch under **Settings → API keys**. Revocation takes effect within
  60 seconds.
- Never share a key, never commit one, and use a dedicated key per client so you can revoke
  precisely.
- The server never logs, returns or stores your key, and holds no shared or default key.
