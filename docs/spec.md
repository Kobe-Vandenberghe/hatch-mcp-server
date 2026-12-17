# Hatch MCP server · Spec

Status: Draft (owner review pending)

## Problem

Hatch users can create personal API keys (Hatch spec S035) so that programs can act for them. MCP clients such as Claude, Cursor or an agent need a server that turns Hatch's REST API into MCP tools. This repository is that server: a standalone, deployable service that speaks MCP over Streamable HTTP and calls the Hatch API over HTTPS with the caller's own API key.

## Users and stories

- As a **Hatch user**, I want to connect my MCP client to the Hatch MCP server with my personal API key, so that the assistant can manage my projects and deployments.
- As a **Hatch user**, I want destructive tools to be marked as destructive, so that my client asks me before it deletes anything.
- As an **operator**, I want to host the server as one container behind a TLS reverse proxy, configured with environment variables only.

## Acceptance criteria

- **AC1** — Given a request to the MCP endpoint without `Authorization: Bearer ak_…`, the server answers 401 with a `WWW-Authenticate: Bearer` header and calls no Hatch endpoint.
- **AC2** — Given a request with an API key, every Hatch call made while serving that request sends exactly that key as `Authorization: Bearer <key>`. Keys from different requests never mix. The server has no shared or default key.
- **AC3** — The server never writes an API key to logs, tool results or error messages.
- **AC4** — Every tool in the tool list below calls only the Hatch endpoint mapped to it.
- **AC5** — Tool inputs are validated before any Hatch call (UUIDs, positive integers, enums, required text). Invalid input returns a tool error and makes no Hatch call.
- **AC6** — A Hatch error (problem details, 4xx or 5xx) or a network error or timeout becomes a tool result with `isError: true` and a short message with the status and Hatch's `title`/`detail`. A Hatch 401 tells the user that the key is invalid, expired or revoked.
- **AC7** — `hatch_delete_project` and `hatch_delete_env_var` carry `destructiveHint: true`. Read tools carry `readOnlyHint: true`. Write tools carry `readOnlyHint: false, destructiveHint: false`.
- **AC8** — `GET /healthz` answers 200 without authentication and without calling Hatch.
- **AC9** — The server starts only with a valid configuration; a missing or invalid `HATCH_API_BASE_URL` stops start-up with a clear message.

## Business rules

- **BR1** — A Hatch API key has all rights of its owner. Hatch has no key scopes (S035 lists scopes as out of scope), so the server cannot narrow them; tool annotations and the client's confirmation prompts are the only guard rails.
- **BR2** — The server never touches the Hatch database. It uses only the public Hatch HTTP API under `/api`.
- **BR3** — API key management (`/api/iam/api-keys`) is not exposed: Hatch answers 403 for API-key callers (S035-BR5).
- **BR4** — GitHub App installation flows (start, discover, connect, disconnect), webhooks, redrives and server-sent-event log streams are not exposed: they need a browser, a machine secret, an operator role or a long-lived stream.
- **BR5** — Agent projects (`projectType: AGENT`) are not created through MCP, because that would pass a Telegram bot token and an OpenRouter key through the model's context.
- **BR6** — Hatch has no "stop deployment" endpoint. The only destructive operations are deleting a project and deleting an environment variable.

## Tool list

All paths are relative to `HATCH_API_BASE_URL` (for example `https://hatch.example.com`). Every call sends the caller's key. Key scope column: Hatch keys have no scopes (BR1), so every tool needs "any active key of the owner".

| Tool | Hatch endpoint | Kind | Annotations |
| --- | --- | --- | --- |
| `hatch_get_current_user` | `GET /api/iam/me` | read | readOnly |
| `hatch_list_projects` | `GET /api/projects` | read | readOnly |
| `hatch_get_project` | `GET /api/projects/{projectId}` | read | readOnly |
| `hatch_create_project` | `POST /api/projects` (WEBSITE or MCP) | write | not destructive |
| `hatch_rename_project` | `PATCH /api/projects/{projectId}` | write | idempotent |
| `hatch_update_build_settings` | `PATCH /api/projects/{projectId}/build-settings` | write | idempotent |
| `hatch_delete_project` | `DELETE /api/projects/{projectId}` (202) | **destructive** | destructive |
| `hatch_list_env_vars` | `GET /api/projects/{projectId}/env-vars` | read | readOnly |
| `hatch_create_env_var` | `POST /api/projects/{projectId}/env-vars` | write | not destructive |
| `hatch_update_env_var` | `PATCH /api/projects/{projectId}/env-vars/{envVarId}` | write | idempotent |
| `hatch_delete_env_var` | `DELETE /api/projects/{projectId}/env-vars/{envVarId}` (204) | **destructive** | destructive |
| `hatch_deploy_project` | `POST /api/projects/{projectId}/deployments` (202, body `{}`) | write | not destructive |
| `hatch_list_deployment_overview` | `GET /api/deployment-overview` | read | readOnly |
| `hatch_list_project_deployments` | `GET /api/projects/{projectId}/deployments?limit&beforeId&beforeTime` | read | readOnly |
| `hatch_get_deployment` | `GET /api/deployments/{deploymentId}` | read | readOnly |
| `hatch_read_deployment_logs` | `GET /api/deployments/{deploymentId}/attempts/{buildAttemptId}/logs?afterSequence&limit` | read | readOnly |
| `hatch_get_github_installation` | `GET /api/repositories/installations` | read | readOnly |
| `hatch_list_repositories` | `GET /api/repositories?installationId` | read | readOnly |
| `hatch_list_repository_branches` | `GET /api/repositories/{repositoryId}/branches` | read | readOnly |

## Non-functional requirements

- **Transport:** MCP Streamable HTTP on one path (default `/mcp`), stateless (no MCP session state on the server), so any replica can serve any request.
- **TLS:** the service listens on plain HTTP inside its network; TLS terminates at a reverse proxy (Traefik, Caddy, nginx, a cloud load balancer). The README says the endpoint must only be exposed over HTTPS, because the API key travels in a header.
- **Secrets:** no secret in the repository or image. The server holds no secret of its own.
- **Timeouts:** each Hatch call has a timeout (default 15 s).

## Out of scope

- OAuth sign-in for MCP clients (Hatch does not offer it yet).
- Rate limiting (left to the reverse proxy).
- Streaming log tails.
