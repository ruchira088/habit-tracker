# Dayleaf repository guide

This guide applies to the whole repository. Claude Code reads the same instructions through the `CLAUDE.md` symlink. Update `AGENTS.md` when changing the development workflow. See [README.md](README.md) for setup and deployment details.

## Local development

Use Node 26, npm and Docker Compose. Run `npm ci` after cloning. Keep `package-lock.json` in sync with dependency changes.

```sh
docker compose up -d --wait postgres
npm start
```

Open http://localhost:5173. Vite proxies `/api` to Fastify on port 8080. Port 9090 serves metrics. The development database uses port 55432 and a persistent volume. Demo data lives in browser storage. Sign up to exercise server persistence.

## Where to make changes

- React Router routes live in `app/routes.ts`. Keep page flows in `app/pages/`, reusable UI in `app/components/`, and API calls in `app/services/client.ts`.
- Share Zod schemas through `app/models/Habit.ts`. The Docker image copies this directory into the API runtime. Node executes TypeScript directly, so use explicit `.ts` extensions for relative imports in server code.
- Keep calendar calculations in `app/services/calendar.ts`. Activity keys represent local calendar days in YYYY-MM-DD format. A count of zero clears the entry. Keep the demo and authenticated flows consistent.
- Fastify starts in `api/main.ts`. HTTP handlers live in `api/web/routes.ts` and persistence in `api/service/`. Scope every habit read and mutation to the signed-in account. Use parameterized SQL and preserve the session cookie and request header checks.
- Add numbered SQL files under `api/migrations/`. Applied filenames are recorded in PostgreSQL. Keep migrations compatible with rolling deployments where old and new API pods run together.

## Verification

Run the relevant checks for your change. The full application checks mirror CI.

```sh
docker compose up -d --wait test-postgres
npm run typecheck
npm run lint
python3 -m unittest discover -s scripts
npm test
npm run build
npm ci --prefix cdk-deploy
npm run typecheck --prefix cdk-deploy
npx playwright install chromium
npm run e2e
```

Tests write data. Use the disposable PostgreSQL instance on port 55433 or set `TEST_DATABASE_URL` to a dedicated test database. Playwright serves the built SPA, so rebuild after frontend edits. Cover account isolation and cross-instance behavior in `tests/habits.test.ts`. Exercise desktop and mobile flows in `tests/dashboard.spec.ts`.

## Deployment

- Check playbook syntax with `ansible-playbook --syntax-check playbooks/deploy.yml`. Running the playbook normally changes a live cluster. Use mocked Kubernetes commands for local rollout tests.
- Branch pushes and manual dispatch publish a multi-platform image. Main deploys to staging, then waits for production approval. Only the approval job may be superseded. Keep production mutations in the serialized rollout job with cancellation disabled. Other branches use disposable dev namespaces removed on merge or deletion. Keep branch naming consistent through `playbooks/vars/release.yml`. Ansible installs the registry Secret, PostgreSQL and the API in that order. Keep readiness database-aware and liveness independent of PostgreSQL.
- The frontend stack in `cdk-deploy/stack.ts` deploys the tested client to S3 and CloudFront after Kubernetes readiness. When replacing a legacy site, verify CloudFront first. Keep the Kubernetes image API-only and redirect old page URLs to the corresponding frontend host. Keep the SPA route list aligned with `app/routes.ts` and `api/web/routes.ts`. Keep `/api/*` uncached and separate from SPA rewrites. Dev teardown must target only the stack for that branch.
- AWS SSM supplies the kubeconfig, GHCR credentials and PostgreSQL credentials. Preserve `no_log` on secret-bearing tasks and cleanup on failure. Keep decrypted values, rendered Secrets, local databases and kubeconfigs out of Git and logs.
