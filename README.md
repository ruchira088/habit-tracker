# Dayleaf

A TypeScript habit tracker with a React Router SPA and a Fastify API backed by PostgreSQL. Each habit has a week-by-week calendar. Choose **Log today** for one check-in or select any square to adjust that day's count. Zero clears the day. Shades represent 0, 1, 2, 3 and 4+ check-ins. A streak counts consecutive active days through today or yesterday. Active days count the displayed weeks.

## Run locally

Use Node 26, npm and Docker Compose. Start the persistent PostgreSQL 17 database and the app with

```sh
npm ci
docker compose up -d --wait postgres
npm start
```

Open http://localhost:5173. The Vite server proxies API requests to port 8080. To serve the built app on one origin, run `npm run build && npm run serve` and open http://127.0.0.1:8080.

Demo changes are stored in this browser. Select **Sign in** then **Create account** for an empty private dashboard. Email and password accounts use scrypt hashes and revocable 30-day HTTP-only cookie sessions. There is no email verification or password recovery. Dates follow the browser's local calendar.

## Structure and verification

- Following [react-template](https://github.com/ruchira088/react-template), `app/` contains React Router routes, pages, components, typed Axios services and Zod models. Vite builds the SPA with Tailwind CSS. The API serves the same build in production.
- Following [javalin-seed](https://github.com/ruchira088/javalin-seed), `api/` separates startup, HTTP routing and persistence. It includes JSON request logs, correlation IDs, problem details, health and build metadata at `/service/health` and `/service/info`, a route inventory at `/openapi.json` and Prometheus counters at `/metrics` on the management port.
- Start the disposable PostgreSQL test server with `docker compose up -d --wait test-postgres`. Run `npm run typecheck`, `npm run lint` and `npm test`. For browser tests, run `npm run build`, `npx playwright install chromium` and `npm run e2e`. Both suites use port 55433 or a dedicated database specified by `TEST_DATABASE_URL`. Stop the disposable database with `docker compose stop test-postgres`.
- API defaults are `HOST=127.0.0.1`, `PORT=8080`, `MANAGEMENT_PORT=9090` and `DATABASE_URL=postgresql://dayleaf:local-only@127.0.0.1:55432/dayleaf` for local development. Set `NODE_ENV=production` behind HTTPS to require secure cookies.

## Deploy

Build with `docker build -f playbooks/docker/Dockerfile -t habit-tracker .`. The Kubernetes playbook provisions PostgreSQL 17 and supplies `DATABASE_URL` to the API. Terminate TLS at the ingress and expose only port 8080 to it. Keep port 9090 internal.

GitHub Actions checks pushes and PRs. Manual dispatch also publishes to GHCR and runs the Ansible playbook for dev, staging or production. Configure deployment approvals, ingress, DNS and the cert-manager issuer `lets-encrypt`. Adjust the home.ruchij.com hosts in `playbooks/deploy.yml` for your cluster.

Ansible reads the cluster kubeconfig from an existing AWS Systems Manager SecureString in `ap-southeast-2`. Dev and staging use `/infrastructure/dev/k8s/config`. Production uses `/infrastructure/prod/k8s/config`. The deployment role needs read and decrypt access to the selected parameter, and the runner needs network access to the cluster. The playbook sets `KUBECONFIG` for all deployment tasks and removes the temporary mode-0600 file on success or task failure. No GitHub kubeconfig secret is required.

### GHCR credentials

The publish and deploy jobs assume `github_iam_role` through GitHub OIDC. Both read existing SecureStrings in `ap-southeast-2` and require `ssm:GetParameter` and decryption access.

- Publishing streams `/github/packages/read-write-token` into `docker login --password-stdin` after the build. The runner removes the temporary Docker configuration on exit.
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
