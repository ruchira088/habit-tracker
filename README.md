# Dayleaf

**Production** · [https://dayleaf.ruchij.com](https://dayleaf.ruchij.com)

A TypeScript habit tracker with a React Router SPA and a Fastify API backed by PostgreSQL. Each habit has a week-by-week calendar. Choose **Log today** for one check-in or select any square to adjust that day's count. Zero clears the day. Shades represent 0, 1, 2, 3 and 4+ check-ins. A streak counts consecutive active days through today or yesterday. Active days count the displayed weeks.

## Cutting back

Choose **Reduce** on a new or existing habit. Set a weekly maximum, then use **Log occurrence** to record the first occurrence of the day. Select today's count or any previous date to adjust it. Brighter squares mean more occurrences. Blank days mean nothing was logged.

Each week starts on Monday. The card compares logged totals through today with the same weekdays last week. Select **Weekly limit** to lower your target, including to zero. Changing the goal preserves the counts. **Build** remains the default for existing habits and uses streaks.

## Run locally

Use Node 26, npm and Docker Compose. Start the persistent PostgreSQL 17 database and the app with

```sh
npm ci
docker compose up -d --wait postgres
npm start
```

Open http://localhost:5173. The Vite server proxies API requests to port 8080. To serve the built app on one origin, run `npm run build && npm run serve` and open http://localhost:8080. Passkeys do not work on an IP address.

Signed-out visitors see the landing page at `/`. Its interactive sample resets on reload. **Try the demo** opens `/demo`, where edits are stored in this browser. Signed-in users go directly to their dashboard at `/`. Select **Sign in** then **Create account** for an empty private dashboard. Email and password accounts use scrypt hashes and revocable 30-day HTTP-only cookie sessions. Signed-in users can add passkeys from the account menu after confirming their password, and then sign in without an email or password. The password keeps working. There is no email verification or password recovery. Dates follow the browser's local calendar.

## Structure and verification

- Following [react-template](https://github.com/ruchira088/react-template), `app/` contains React Router routes, pages, components, typed Axios services and Zod models. Vite builds the SPA with Tailwind CSS. The API serves the same build in production.
- Following [javalin-seed](https://github.com/ruchira088/javalin-seed), `api/` separates startup, HTTP routing and persistence. It includes JSON request logs, correlation IDs, problem details, health and build metadata at `/service/health` and `/service/info`, a route inventory at `/openapi.json` and Prometheus counters at `/metrics` on the management port.
- Start the disposable PostgreSQL test server with `docker compose up -d --wait test-postgres`. Run `npm run typecheck`, `npm run lint` and `npm test`. For browser tests, run `npm run build`, `npx playwright install chromium` and `npm run e2e`. Both suites use port 55433 or a dedicated database specified by `TEST_DATABASE_URL`. Stop the disposable database with `docker compose stop test-postgres`.
- API defaults are `HOST=127.0.0.1`, `PORT=8080`, `MANAGEMENT_PORT=9090` and `DATABASE_URL=postgresql://dayleaf:local-only@127.0.0.1:55432/dayleaf` for local development. Set `NODE_ENV=production` behind HTTPS to require secure cookies. Set `FRONTEND_HOST` to the public hostname as well. Passkeys are bound to that host, so each environment needs its own and changing the hostname invalidates existing ones.

## Deploy

Build with `docker build -f playbooks/docker/Dockerfile -t habit-tracker .`. The Kubernetes playbook provisions PostgreSQL 17 and supplies `DATABASE_URL` to the API. Terminate TLS at the ingress and expose only port 8080 to it. Keep port 9090 internal.

[Build Pipeline](https://github.com/ruchira088/habit-tracker/actions/workflows/build-pipeline.yml) checks pushes and pull requests. PR events only run checks. For a branch push or manual rerun on a branch, the publish job builds one multi-platform GHCR API image for linux/amd64 and linux/arm64. Tags include the branch alias and a branch-specific full Git SHA. Deployments use the latter.

- Feature branches deploy to isolated dev namespaces. A normalized prefix and a hash of the original ref distinguish branches. Merging a same-repository PR or deleting its branch triggers automatic removal of the matching dev namespace **including its disposable database** and branch images. Shared image versions are retained.
- Main deploys to [staging](https://staging.dayleaf.ruchij.com). After staging is ready, use **Review deployments** in GitHub Actions to approve [production](https://dayleaf.ruchij.com). A newer successful staging run supersedes an older pending approval. The Production environment tracks the approval step. Check the separate **Deploy to production** job for rollout status. An active rollout runs to completion before another one starts. The production playbook publishes a dated GitHub release for the deployed SHA after the rollout succeeds.
- Keep the GitHub Staging and Production environments restricted to main, with a required reviewer on Production. The approval rule lives in repository settings. Configure ingress, DNS and the cert-manager issuer `lets-encrypt`. Hostnames and image naming live in `playbooks/vars/release.yml`.

For a local image build without publishing, use `GITHUB_REF_NAME=$(git branch --show-current) GITHUB_SHA=$(git rev-parse HEAD) ansible-playbook playbooks/build-docker-images.yml`. CI calls `build-and-publish-docker-images.yml`. The environment entry points are `dev-deploy.yml`, `staging-deploy.yml`, `production-deploy.yml` and `dev-remove.yml`.

Ansible reads the cluster kubeconfig from an existing AWS Systems Manager SecureString in `ap-southeast-2`. Dev and staging use `/infrastructure/dev/k8s/config`. Production uses `/infrastructure/prod/k8s/config`. The deployment role needs read and decrypt access to the selected parameter, and the runner needs network access to the cluster. The playbook sets `KUBECONFIG` for all deployment tasks and removes the temporary mode-0600 file on success or task failure. No GitHub kubeconfig secret is required.

### Frontend on S3 and CloudFront

Each environment deploys a CDK stack in us-east-1. Staging uses `staging.dayleaf.ruchij.com`, production uses `dayleaf.ruchij.com`, and dev uses the branch slug under `dayleaf.ruchij.com`. The Kubernetes hosts serve the API and permanently redirect old page URLs to Dayleaf. Keep their DNS and TLS active for CloudFront. The first rollout verifies CloudFront against the existing API before removing the old SPA from Kubernetes. Sign in again on the new hostname because cookies and demo storage are host-specific.

The pipeline restores the tested client archive before each rollout. CDK stages the assets in its bootstrap bucket and uploads them to a private site bucket through two deployments. The HTML entry point is published last, with a CSP derived from its inline scripts, followed by a CloudFront invalidation. Previously hashed files remain available for open tabs. The production stack has termination protection and retains its site bucket. Dev cleanup deletes the matching branch stack.

CloudFront uses origin access control for S3. A viewer-request function maps SPA routes to the entry point. The separate HTTPS `/api/*` behavior forwards cookies and request headers to the environment's Kubernetes ingress with caching disabled. No API hostname is baked into the bundle.

For a staging synthesis, run `npm run build`, then from `cdk-deploy/` run `npm ci`, `npm run typecheck` and `STAGE=staging BRANCH_SLUG=main npm run cdk -- synth --quiet`. The CDK CLI needs AWS access to look up the public Route 53 zone. Deployments use the existing CDK bootstrap roles and require a reachable HTTPS API origin.

### GHCR credentials

The publish, deploy and cleanup jobs assume `github_iam_role` through GitHub OIDC. Both read existing SecureStrings in `ap-southeast-2` and require `ssm:GetParameter` and decryption access.

- Publishing streams `/github/packages/read-write-token` into `docker login --password-stdin` after the build. Ansible removes the temporary Docker configuration on exit. Branch cleanup uses the same token and requires package read and delete access.
- Deployment reads `/github/ghcr/docker-config` as a base64-encoded Docker config JSON and refreshes the namespace's `docker-registry-credentials` Secret before the rollout. Only the API Deployment references this pull Secret. Run deployment again after rotating the SSM pull credentials.

### In-cluster PostgreSQL

Each dev branch, staging and production gets a separate namespace. The playbook creates the namespace, deploys the database resources in [playbooks/k8s/postgres](playbooks/k8s/postgres), waits for the StatefulSet to become ready and then rolls out the API. The internal service is `postgres-service:5432`.

- One PostgreSQL 17 pod runs as UID 999 with a 10 GiB ReadWriteOnce claim named `postgres-data-postgres-0`. The default storage class is `local-path`. Override it with `-e postgres_storage_class=...` before the first deployment.
- The home cluster uses the [k8s-postgres AppArmor profile](playbooks/k8s/postgres/apparmor/README.md). Load it on eligible nodes. For clusters that use the runtime default, pass `-e postgres_apparmor_profile=`.
- The database survives pod replacement. Local storage ties the database to one node and provides no failover. Back up the database and Secret separately before deleting a namespace or replacing its storage. Namespace deletion can destroy the data.

Two stateless API pods share sessions and activity. Each pool opens up to ten connections. Allow capacity for an extra pod during rolling updates. Readiness checks query PostgreSQL at `/service/health`. Liveness checks use `/service/live` without touching the database.

At startup, the API applies pending SQL files in `api/migrations` in filename order under a PostgreSQL transaction-level advisory lock. Add new numbered files for changes and keep migrations compatible with the previous app version during rollouts.

### Database credentials in AWS Systems Manager

The deploy job assumes `github_iam_role` via GitHub OIDC. Ansible reads three SecureStrings from Parameter Store in `ap-southeast-2` using `amazon.aws.ssm_parameter`. The deployment identity needs `ssm:GetParameter` and permission to decrypt the parameters. Local playbook runs need the `amazon.aws` collection, boto3 and botocore in the Ansible controller environment. Local Docker Compose uses its own development credentials.

| Deployment | Parameter prefix |
| --- | --- |
| Dev branches and staging | `/habit-tracker/development/database/` |
| Production | `/habit-tracker/production/database/` |

Each prefix contains `user` and `password` for the non-superuser application login, plus `admin-password` for the PostgreSQL administrator. Dev and staging share credentials but have separate databases. The API receives only the application connection URL from the namespace's `habit-tracker-postgres` Secret. Pods need no AWS credentials.

On first deployment, Ansible creates the Secret from SSM. On subsequent deployments it checks that the Secret still matches. A mismatch stops the rollout because PostgreSQL only runs the bootstrap SQL on an empty volume. For rotation, coordinate the PostgreSQL role changes, SSM values and Kubernetes Secrets across every affected namespace, then restart pods to reload their environment. Changing SSM alone does not rotate database passwords.
