# Agent Development Guide

## Commands

- `pnpm dev` - Start all dev servers (web:3000, admin:3001, space:3002, live:3100); the API runs in Docker via `docker-compose-local.yml` on :8000
- `pnpm build` - Build all packages and apps
- `pnpm check` - Run all checks (format, lint, types)
- `pnpm check:lint` - OxLint across all packages
- `pnpm check:types` - TypeScript type checking
- `pnpm fix` - Auto-fix format and lint issues
- `pnpm turbo run <command> --filter=<package>` - Target specific package/app

## Code Style

- **Imports**: Use `workspace:*` for internal packages, `catalog:` for external deps
- **TypeScript**: Strict mode enabled, all files must be typed
- **Formatting**: oxfmt, run `pnpm fix:format`
- **Linting**: OxLint with shared `.oxlintrc.json` config
- **Naming**: camelCase for variables/functions, PascalCase for components/types
- **Error Handling**: Use try-catch with proper error types, log errors appropriately
- **State Management**: MobX stores live in each app's `store/` folder (`apps/web/store`, `apps/space/store`, `apps/admin/store`); stores shared across apps go in `packages/shared-state`
- **Testing**: All features require unit tests, use existing test framework per package
- **Components**: Primitives come from the published `@makeplane/propel` npm package (`@makeplane/propel/components/*`, `elements/*`, `icons`); composite/Plane-specific components live in `@plane/blocks` (`packages/blocks`, subpath imports only, e.g. `@plane/blocks/toast`)

## Backend dependencies (uv)

`apps/api` dependencies are managed with [uv](https://docs.astral.sh/uv/): declared in `apps/api/pyproject.toml`, pinned in `apps/api/uv.lock` (commit both). Groups: `dev` and `test` (installed by default; they use `psycopg-binary`), `production` (gunicorn + the source-built `psycopg-c`; production image and migration-check only). Lint config lives in `apps/api/ruff.toml`.

- uv must be exactly the `required-version` in `apps/api/pyproject.toml` (`uv self update <version>`); bump it together with the uv image in both Dockerfiles
- Set up a local env: `cd apps/api && uv sync`
- Inside the dev/test containers, always pass `--inexact` (`uv sync --inexact`): uv targets the image's system Python there, and an exact sync would uninstall pip
- Add/upgrade a dependency: `uv add <pkg>==<version>` (or `--group test`/`--group dev`), or edit `pyproject.toml` and run `uv lock`
- Run tools: `uv run python manage.py ...`, `uv run ruff check .`

## Migrations

- Generate migrations with `uv run python manage.py makemigrations <app> -n <name>`. The command also rewrites `apps/api/migrations_lockfile.txt`; commit it with the migration and never edit it by hand
- A merge conflict in the lockfile means another PR added a migration to the same app first: merge `preview`, delete your migration, and run `makemigrations` again
- `migration-check.yml` fails a PR that touches migrations when the lockfile does not match the migration graph

## Backend tests (Docker)

The Django/pytest suite for `apps/api` runs in an isolated stack defined by `docker-compose-test.yml` at the repo root.

Prereq (once): `./setup.sh` — generates `apps/api/.env` from `.env.example`.

- Full suite: `docker compose -f docker-compose-test.yml up --build --abort-on-container-exit --exit-code-from api-tests`
- Subset: `docker compose -f docker-compose-test.yml run --rm --build api-tests pytest -m unit`
- Teardown: `docker compose -f docker-compose-test.yml down -v`

See `apps/api/tests/RUNNING_TESTS.md` for the full walkthrough and troubleshooting; see `apps/api/plane/tests/TESTING_GUIDE.md` for test conventions and fixtures.

## Translations

Strings live in `packages/i18n/src/locales/<lang>/<namespace>.json`; `en` is the source of truth and every locale must have the same keys. Use the `translate` skill when changing locale files, and run `pnpm --filter=@plane/i18n sync:check` (CI runs it with `--ci`).

## Pull requests

Open PRs against `preview`. New `.py`, `.ts` and `.tsx` files need the `COPYRIGHT.txt` header (checked in CI, see `COPYRIGHT_CHECK.md`).

## Self-hosting this fork (Docker Compose)

Production runs the official community stack (`deployments/cli/community/docker-compose.yml` + `variables.env`, copied to a deploy folder outside the repo as `docker-compose.yml` + `.env`) with this fork's images swapped in by a `docker-compose.override.yml`. Never commit the deploy folder or its `.env` (it holds `SECRET_KEY` and the database/MinIO passwords).

- Build the fork images from the repo root (they are local, not pushed to a registry):
  - backend (api, worker, beat-worker, migrator): `docker build -f apps/api/Dockerfile.api -t plane-backend:worklog apps/api`
  - web: `docker build -f apps/web/Dockerfile.web -t plane-frontend:worklog .`
  - admin, space, live and proxy keep the official `makeplane/*` images
- `docker-compose.override.yml` in the deploy folder:
  ```yaml
  services:
    web:
      image: plane-frontend:worklog
      volumes: ["./caddy/Caddyfile.web:/etc/caddy/Caddyfile:ro"]
    admin:
      volumes: ["./caddy/Caddyfile.admin:/etc/caddy/Caddyfile:ro"]
    api: { image: plane-backend:worklog }
    worker: { image: plane-backend:worklog }
    beat-worker: { image: plane-backend:worklog }
    migrator: { image: plane-backend:worklog }
  ```
  The Caddyfiles are `apps/web/caddy/Caddyfile` and `apps/admin/caddy/Caddyfile` with the static `rate_limit` raised from `events 300` to `events 5000`: 300 req/min per IP breaks loading the app (hundreds of JS chunks).
- First start: `docker compose up -d` in the deploy folder (`migrator` applies the migrations). Set `APP_DOMAIN`, `WEB_URL`, `CORS_ALLOWED_ORIGINS` and `LISTEN_HTTP_PORT` in `.env` for the address users open.
- Update one part: before building, tag the running image for rollback (`docker tag plane-backend:worklog plane-backend:prev`), build, then recreate only what changed:
  - backend: `docker compose up -d api worker beat-worker` (run `docker compose up -d migrator` first when the change has migrations)
  - web: `docker compose up -d web`
  - rollback: `docker tag plane-backend:prev plane-backend:worklog && docker compose up -d api worker beat-worker`
- Back up before destructive data changes: `pg_dump` inside the db container (`PGPASSWORD="$POSTGRES_PASSWORD" pg_dump -h 127.0.0.1 -U plane -d plane`).
- The pre-commit hook (`pnpm lint-staged`) needs Node 22+; with an older host Node, run it in `node:22` with the repo mounted (`corepack pnpm lint-staged`).

## Plane MCP

The official `plane-mcp-server` (Python, stdio) talks to this fork's public API (`/api/v1`, `X-API-Key`). Full user guide: `docs/mcp.md`.

- Config (`~/.claude.json`, `mcpServers.plane`): `command` = the venv's `plane-mcp-server`, `args: ["stdio"]`, env `PLANE_API_KEY` (a Personal Access Token), `PLANE_WORKSPACE_SLUG`, `PLANE_BASE_URL` (e.g. `http://localhost:8090`). A running session keeps the config it started with: reconnect with `/mcp` after a change (a stale key answers `403 Given API token is not valid`).
- This fork adds what the community edition lacks:
  - `page` with `project_id`: project pages (list, retrieve, create with `parent_id`, update, archive, delete) — `apps/api/plane/api/views/page.py`
  - `page` without `project_id`: the workspace wiki (a hidden pages-only project)
  - `collection` and `page set_collection`: the wiki folders (list all with their path, create at the root, rename, delete, file and move pages) — `apps/api/plane/api/views/collection.py`
- Behaviours that differ from Plane Cloud: deleting a collection never archives its pages (they move up one level); a page's parent is fixed at creation; collection members, private collections, page ↔ work item links and page templates are not supported.
- Pages must be archived before they can be deleted. Do not edit a page through the MCP while it is open in a browser: the editor saves its in-memory copy over the change.
- API keys are rate limited (`API_KEY_RATE_LIMIT`, 60/minute by default): pace bulk operations (~1 call/second, back off on `429`).
- When the MCP tool itself is unavailable, the same calls work through its SDK: `~/.local/share/plane-mcp/bin/python3` with `from plane.client import PlaneClient` (`client.pages`, `client.collections`).
