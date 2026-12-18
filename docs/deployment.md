# Deployment

## Local Docker

```bash
cp .env.example .env
npm run docker:up
```

Services:

- Frontend: `http://localhost:4200`
- Backend: `http://localhost:3000/api/v1`
- Swagger: `http://localhost:3000/api/docs`
- Metrics: `http://localhost:3000/metrics`
- Prometheus: `http://localhost:9090`
- Grafana: `http://localhost:3001`

## Local Two-Node Proof Stack

Use the dedicated multi-node compose file when you need a repeatable local proof for owner routing, Redis-backed room ownership, pipe-enabled remote publisher/subscriber flows, drain behavior, and soak cleanup:

```bash
npm run docker:start:multi-node
npm run seed:dummy-users:multi-node
npm run test:live-soak:local
npm run docker:down:multi-node
```

What it starts:

- MongoDB on host `127.0.0.1:27018`
- Redis on host `127.0.0.1:6379`
- Backend node A on `http://127.0.0.1:3000`
- Backend node B on `http://127.0.0.1:3002`
- Distinct host candidate UDP ranges: `40000-40020` and `40021-40040`
- Distinct pipe UDP ranges: `41000-41020` and `41021-41040`

The local proof stack sets `ENABLE_PIPE_TRANSPORT=true`, `MEDIA_WORKER_MODE=worker`, stable compose node IDs, and a local-only operations token. It is intentionally a local proof harness, not a production secret template. The soak report is written to `reports/live-soak/` and should be attached to any local scale signoff.

This proof does not replace staging validation for public TURN, public ICE candidate reachability, shared ingress stickiness, or Kubernetes UDP media exposure.

## Kubernetes

```bash
kubectl apply -f infra/k8s/namespace.yaml
# Install cert-manager and External Secrets Operator (or create a private Secret
# using secret.example.yaml) before applying the dependent workloads.
kubectl apply -f infra/k8s/external-secret.example.yaml
kubectl apply -f infra/k8s/configmap.yaml
kubectl apply -f infra/k8s/certificates.yaml
kubectl apply -f infra/k8s/storage.yaml
kubectl apply -f infra/k8s/backend.yaml
kubectl apply -f infra/k8s/coturn.yaml
kubectl apply -f infra/k8s/frontend.yaml
kubectl apply -f infra/k8s/hpa.yaml
kubectl apply -f infra/k8s/pod-disruption-budgets.yaml
kubectl apply -f infra/k8s/ingress.yaml
# Optional when Prometheus Operator CRDs are installed:
kubectl apply -f infra/k8s/monitoring.yaml
```

The manifests use a stable `OnDelete` StatefulSet for host-network backend media, host-network Coturn replicas, required pod anti-affinity, encrypted cross-node pipe transport, cert-manager TLS, an RWX artifact volume, graceful node drain, and scale-up-only HPA behavior. Replace all example domains, public IPs, storage classes, issuer names, and secret-store references before applying them.

Before declaring production readiness:

- Replace `secret.example.yaml` with real secrets and move credentialed `MONGODB_URI` / `REDIS_URL` out of ConfigMaps.
- Permit the full configured UDP ranges for `HOST_CANDIDATE_PORT_RANGE`, `PIPE_PORT_RANGE`, and Coturn relay ports in node firewalls/security groups.
- Confirm host-network nodes have browser-reachable public IPs or explicit 1:1 UDP NAT mappings before relying on `status.hostIP` as `ICE_ANNOUNCED_ADDRESS`.
- Point `turn.sfu.example.com` at the Coturn host and verify UDP, TCP, and TLS TURN allocations.
- Keep cross-node signaling behind the shared ingress only while `ENABLE_PIPE_TRANSPORT=true`; otherwise provide truly node-specific `NODE_PUBLIC_URL` values for owner redirects.
- Verify `PUBLIC_URL`, `NODE_PUBLIC_URL`, `PIPE_ADVERTISE_IP`, `ICE_STUN_SERVERS`, `ICE_TURN_SERVERS`, `ICE_ANNOUNCED_ADDRESS`, and TURN public/announced addresses match the addresses remote browsers and peer nodes really use.
- Verify the frontend resolves the real backend origin in staging. Non-local frontend builds now default to same-origin `/api/v1` and `/sfu`; if the frontend is served from a different host than the backend ingress, override `/env.js` with `apiBaseUrl` and `socketUrl`.
- Set `CORS_ALLOWED_ORIGINS` to explicit `https://` browser origins. Production validation rejects wildcards, localhost origins, and origin values with paths or query strings.
- Store `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `TURN_SECRET`, `OPERATIONS_TOKEN`, `WEBHOOK_SECRET_ENCRYPTION_KEY`, and optional pipe/S3 secrets outside version control. Production validation rejects known placeholders and reused shared-secret values.

### Server-Side Runtime Config

Treat these values as the minimum deployment-facing config surface that must be correct before any staged signoff means much:

| Key | What it must describe | How to verify it at runtime |
| --- | --- | --- |
| `PUBLIC_URL` | The shared control-plane URL operators and clients are meant to reach. In production it must not be localhost or a wildcard address. | `GET /api/v1/media/diagnostics/node` -> `addressing.publicUrl` |
| `NODE_PUBLIC_URL` | The externally reachable URL for this specific node. In single-host staging it may match `PUBLIC_URL`; in multi-node staging it should identify the real node entrypoint. | `GET /api/v1/media/diagnostics/node` -> `addressing.nodePublicUrl` |
| `TURN_URIS` | Comma-separated browser TURN URIs returned by `GET /api/v1/media/turn-credentials`. Production requires UDP, TCP, and TLS TURN coverage. | `GET /api/v1/media/diagnostics/node` -> `turn.*`; staged browser proof via `npm run test:browser:staging-turn` |
| `ICE_STUN_SERVERS` | Optional comma-separated STUN servers used by the SFU itself to gather server-reflexive candidates. Keep them on UDP and point them at real reachable infrastructure. | `GET /api/v1/media/diagnostics/node` -> `ice.stun*` |
| `ICE_TURN_SERVERS` | Optional comma-separated TURN URIs used by the SFU itself to gather relay candidates. Current RC support is UDP `turn:` only and the backend derives shared-secret credentials from `TURN_SECRET`. | `GET /api/v1/media/diagnostics/node` -> `ice.turn*` |
| `ICE_ANNOUNCED_ADDRESS` | Optional host-candidate public address rewrite for the SFU media plane. Use it when the node binds privately but must advertise a different public host candidate. | `GET /api/v1/media/diagnostics/node` -> `ice.announcedAddress`, `ice.hostCandidateMode` |
| `INGEST_ENABLED` | Backend-only rollout gate for media URL ingest. Keep it `false` in production until the node or cluster is intentionally in the ingest canary set. Disabled mode keeps read and drain/cleanup surfaces usable while blocking create/start/attach/update flows. | Admin ingest create/start/attach should return `503` when disabled; stop/detach should remain usable for rollback |
| `INGEST_ALLOWED_SOURCE_HOSTS` | Optional comma-separated allowlist for server-side ingest source hosts. Leave empty only in trusted local development. | Admin ingest create/update should reject off-list URLs with an explicit policy error |
| `INGEST_SECRET_ENV_PREFIX` | Prefix for environment-backed ingest auth refs. `vault://media/bearer` resolves to `INGEST_SECRET_VAULT_MEDIA_BEARER` by default. Direct `env://VAR_NAME` refs bypass the prefix. | Start an auth-protected ingest and confirm the runtime resolves secrets without echoing plaintext through the API |
| `INGEST_ALLOW_PRIVATE_HANDOFF` | Keep `false` by default so trusted RTP ingest binds to loopback/local-safe addresses only. Override only for explicit local-network ingest topologies. | `GET /api/v1/admin/ingests` runtime state plus node-local ingest attach/start smoke |
| `INGEST_RUNTIME_METRICS_PERSIST_INTERVAL_MS` | How often ingest runtime bitrate/process state is persisted back into the ingest job during live operation. | Watch ingest runtime fields and `sfu_ingest_*` gauges during a running ingest |
| `OPERATIONS_TOKEN` | Operator credential for `/metrics`, `/api/v1/media/*`, and `/api/v1/events/*` control routes. Production requires a non-empty value. | `npm run test:staging:preflight` checks token enforcement |
| `WEBHOOK_SECRET_ENCRYPTION_KEY` | Dedicated encryption key for webhook signing secrets at rest. Production should not rely on the JWT fallback for this. | Boot-time config validation plus create/list/replay smoke through `/api/v1/events/*` |
| `CORS_ALLOWED_ORIGINS` | Comma-separated browser origins allowed to call the API. Production values must be explicit `https://` origins, never wildcard or localhost. | Boot-time config validation and browser preflight from the deployed frontend/admin origins |
| `WEBHOOK_DELIVERY_CONCURRENCY` / `WEBHOOK_DELIVERY_MAX_BATCH_PER_PUMP` / `WEBHOOK_DELIVERY_MAX_CONCURRENT_PER_ENDPOINT` | Backlog throughput and fairness knobs for the shared event delivery pump that now serves both webhook and Redis stream adapters. Keep max batch >= concurrency and per-endpoint concurrency <= total concurrency. | `GET /api/v1/events/diagnostics/summary` -> `dispatch.*`, `deliveryCountsByAdapter`, and backlog behavior under load |
| `EVENT_LOG_RETENTION_DAYS` / `WEBHOOK_DELIVERY_RETENTION_DAYS` / `WEBHOOK_EXHAUSTED_DELIVERY_RETENTION_DAYS` | Policy-driven retention windows for audit events, normal delivery history, and dead-letter history. | `GET /api/v1/events/diagnostics/summary` -> `retention.*` |
| `PIPE_ADVERTISE_IP` | Stable inter-node address other SFU nodes actually dial when `ENABLE_PIPE_TRANSPORT=true`. It must not be localhost or a pod-only address. | `GET /api/v1/media/diagnostics/node` -> `addressing.pipeAdvertiseIp` and pipe health |
| `METRICS_PATH` | Optional extra scrape alias when an environment needs a non-default metrics path. | Probe the configured alias if you use one; `/metrics` remains the canonical endpoint |

The node diagnostics endpoint is the most honest runtime source for this surface. It shows what the process actually booted with, not just what the manifest intended to set.

### Ingest Auth and Runtime Notes

- Ingest source URLs must not embed credentials. Use secret references instead.
- Read APIs intentionally redact secret-bearing fields as `[configured]`; the persisted refs stay server-side only.
- Supported runtime secret patterns are:
  - direct env ref: `env://INGEST_SOURCE_PASSWORD`
  - direct env ref: `env:INGEST_SOURCE_PASSWORD`
  - prefixed ref: `vault://media/bearer` -> `${INGEST_SECRET_ENV_PREFIX}VAULT_MEDIA_BEARER`
- Current ingest output support remains intentionally narrow:
  - video: H264
  - audio: Opus
  - transport into SFU: trusted local RTP/RTCP
- The Phase 6 metrics you should expect during live ingest are:
  - `sfu_ingest_jobs`
  - `sfu_active_ingests`
  - `sfu_ingest_restarts_total`
  - `sfu_ingest_failures_total`
  - `sfu_ingest_input_bitrate_bps`
  - `sfu_ingest_output_bitrate_bps`
  - `sfu_ingest_output_rtp_packet_rate`
  - `sfu_ingest_runtime_rss_bytes`
  - `sfu_ingest_runtime_cpu_user_micros`
  - `sfu_ingest_runtime_cpu_system_micros`

### Kubernetes UDP Media Plane

The checked-in Kubernetes profile chooses `hostNetwork: true` for backend media and Coturn. If that does not fit the target platform, replace it with one of these explicitly validated exposure models:

1. `hostNetwork: true`
   - Simplest path for fixed-node clusters.
   - Backend binds directly on the node IP for the full UDP media range.
   - Requires node-level port ownership and tighter scheduling discipline.
2. `NodePort` or direct node UDP exposure
   - Works when you can reserve the entire `HOST_CANDIDATE_PORT_RANGE` and, if enabled, `PIPE_PORT_RANGE` on every node.
   - Requires announced/public node addressing to stay stable.
3. UDP `LoadBalancer`
   - Viable only when the platform preserves large UDP port ranges and stable backend affinity.
   - Many managed L4 products are a poor fit for WebRTC media unless validated carefully.

Minimum production expectation:

- Expose every UDP port in `HOST_CANDIDATE_PORT_RANGE`.
- Size `HOST_CANDIDATE_PORT_RANGE` to at least `MEDIA_WORKER_COUNT * MEDIA_WORKER_MAX_TRANSPORTS_PER_WORKER`; worker mode partitions the range so workers never bind the same candidate ports.
- If `ENABLE_PIPE_TRANSPORT=true`, expose every UDP port in `PIPE_PORT_RANGE` between nodes.
- Keep the HTTP service separate from media-plane exposure so readiness and ingress policy do not hide UDP failures.
- Align `PUBLIC_URL`, `NODE_PUBLIC_URL`, Coturn public IP, and any external DNS names with the addresses browsers and peer nodes actually reach.
- Treat pod IPs, localhost, and private RFC1918 addresses as invalid TURN/browser-facing candidates unless clients are inside that same network boundary.

Browser clients may receive explicit UDP/TCP TURN and TLS TURN (`turns:`) URIs. The custom server-side ICE agent remains datagram-based and accepts only explicit UDP TURN entries from `ICE_TURN_SERVERS`. Validate every browser-advertised relay transport in staging before rollout.

### Ingress and Session Ownership

HTTP ingress is part of the control plane only. For stable signaling and media ownership:

- The provided ingress keeps Socket.IO affinity, while encrypted pipe mode allows participants connected to another healthy node to reach owner-hosted media. Do not disable both mechanisms behind a shared URL.
- Do not assume ordinary round-robin HTTP ingress is enough for multi-node admission, reconnect, or host-control workflows.
- Keep media UDP exposure outside the HTTP ingress path; L7 ingress readiness does not prove the media plane is reachable.
- When running more than one backend replica, validate reconnect, host handoff, and node-drain behavior through the real ingress path before calling the deployment GA-ready.

For the checked-in staged signoff path, use direct per-node URLs for `NODE_A_URL` and `NODE_B_URL` during the server-side preflight, then use the shared ingress hostname for `STAGING_BASE_URL` during the browser TURN proof. That split is intentional: it lets the preflight catch per-node config mistakes while the browser step uses the same public hostname real clients use.

The shipped ingress routes `/api` to the backend and `/` to the frontend. That same-origin path layout is what the production frontend expects by default. If your staging or production topology splits frontend and backend across different hosts, publish a custom `/env.js` with explicit runtime endpoints instead of rebuilding the Angular bundle with localhost defaults.

### Public web rendering and search indexing

Build and deploy the frontend image from the repository root with `docker build -f apps/frontend/Dockerfile .`. Deploy the backend first so that `GET /api/v1/teachers/sitemap` is available. The frontend image runs Nginx and a loopback Angular renderer. Keep both the browser and server outputs of the production build together. The browser directory alone is a client fallback with indexing disabled.

- Set `SEO_SITE_ORIGIN` to the primary HTTPS website origin, without a path. The Kubernetes deployment takes this value from `FRONTEND_URL` in `native-sfu-config`. Use the actual public domain before deploying. Canonicals and sitemap URLs use that origin regardless of forwarded host headers.
- Set `SEO_API_ORIGIN` to the trusted backend origin reachable from the renderer. The Kubernetes service uses `http://backend:3000`. The renderer adds `/api/v1` itself. Browser runtime overrides in `env.js` are independent.
- Publish the web container on port 80 through the TLS ingress. Keep port 4000 on loopback. Preserve the separate API and socket routes. Do not rewrite missing pages to the homepage or cache private documents at the CDN.
- Public visits render as guests. Login, booking, classroom, desktop and authenticated routes use a client shell with `noindex`. Admin documents also declare `noindex`. Crawlers can read the directives. Authentication and authorization still govern access.
- The sitemap lists the built-in guides, published English CMS pages and visible, approved teacher profiles. Unpublished policy drafts and duplicate canonical aliases are excluded. A sitemap refresh can take up to five minutes per renderer plus the one-minute public cache. Larger sites get a sitemap index. Revoking a profile removes public access independently of sitemap caching.

Public pages include JSON-LD, Open Graph and Twitter Card metadata in the first HTML response. Profile pages describe the teacher, visible classes and next published individual lesson in the original charge currency. The renderer omits this markup on private, missing and unpublished pages. Regenerate the three 1200 × 630 preview PNGs with `node scripts/render-social-cards.cjs` after changing the bundled brand artwork or fonts.

Serve the renderer and the browser from the same release. Keep HTML and runtime configuration uncached, and use immutable caching only for fingerprinted bundles. The browser can reuse small anonymous discovery responses once on initial load. It still requests current availability, CMS publication and signed-in data. The server stops waiting for exchange rates after 300 ms and shows the original price when conversion is unavailable.

The Chromium portion of `npm run test:seo` records three fresh mobile loads, layout shifts and menu interaction times in the `mobile-lab.json` attachment. Compare like-for-like builds on the same host. Check field Core Web Vitals in Search Console after deployment, once the site has enough traffic.

After deploying, check `/robots.txt`, `/sitemap.xml`, the raw HTML of a profile and its canonical URL. Verify that an unknown path returns HTTP 404 and that a direct request to `/student/login` carries the `X-Robots-Tag` noindex header. Submit the sitemap for the verified domain in Search Console. The local integration check is `npm run test:seo` after the production frontend and backend builds and `node scripts/admin-ci-services.cjs up`. Close the isolated services with `node scripts/admin-ci-services.cjs down` afterwards.

### Teacher discovery and search monitoring

Deploy the backend that supports the optional `guide` filter before deploying the public web image. An earlier backend can ignore the filter and return the general directory. The first `GET /api/v1/teachers/sitemap` page returns the eligible guide keys. The sitemap and directory use the same teacher visibility and subject or teaching market criteria.

Run `npm run test:seo:monitor` to check regression detection. The production-build browser suite also runs the monitor against the local server and a real test database. No external account or site is required for CI.

For a deployed site, set the GitHub Actions **repository variable** `SEO_MONITOR_URL` to its canonical HTTPS origin without a path. Choose **Public SEO monitor** and **Run workflow** to test the configuration. The daily check runs at 04:27 UTC once this variable is set. Scheduled runs skip unconfigured repositories. Enable notifications for failed workflow runs for the operations team. A failed check exits nonzero. Download the `public-seo-report` artifact for the requested paths, HTTP status codes and errors. Reports are kept for 14 days.

To reproduce the check locally, set `SEO_MONITOR_URL` in the environment and run `npm run --silent seo:monitor`. The monitor sends anonymous requests, rejects redirects and reads only the configured origin. It checks crawl rules, sitemap entries, public HTML without JavaScript, social images, canonical links, JSON-LD and noindex restrictions. It compares both directories with the sitemap. Listed guides must be linked and indexable. Omitted guides must return noindex. Review the monitor’s request limit before expanding beyond 32 listed guides. For large sites it inspects the first and one rotating sitemap shard, sampling up to four pages per directory of profiles, resources and custom CMS pages each day.

If a check fails, compare the reported URL with the public HTML and the current publication or profile state. Recheck after the sitemap refresh window for a recent opt-out. A hidden profile must return 404 immediately even while a cached sitemap is catching up. Use Search Console for actual indexing, traffic and field performance.

## Health, Readiness, and Shutdown

Public health routes live outside `/api/v1`:

- `GET /health/live`
- `GET /health/ready`
- `GET /health`
- `GET /health/db`
- `GET /health/redis`

Use `/health/live` for liveness and `/health/ready` for traffic admission. These routes intentionally expose only status-level probe data; use `X-Operations-Token` with media diagnostics for full node, worker, TURN, and incident detail. During planned maintenance:

1. Call `POST /api/v1/media/node/drain` with `X-Operations-Token`.
2. Wait for `/health/ready` to fail and for `/api/v1/media/diagnostics/node` to report `trafficReady=false`.
3. Allow existing sessions to wind down or migrate according to your rollout policy.
4. Send SIGTERM only after the node is drained.
5. Keep `terminationGracePeriodSeconds` long enough for drain plus external load-balancer deregistration.

Do not use a blind sleep as the primary shutdown mechanism. If you add a `preStop` hook, make it invoke the drain workflow and observe readiness withdrawal. The application still needs the actual shutdown signal so it can publish final cluster updates.

## Metrics and Diagnostics

- `/metrics` stays outside the API prefix for Prometheus scraping.
- If `METRICS_PATH` is set to a non-default value, the server also exposes that alias outside the API prefix. Keep `/metrics` as the canonical path in docs, dashboards, and operator habits unless the environment has a strong reason to prefer the alias.
- Development can leave `OPERATIONS_TOKEN` empty; production requires it.
- Send `X-Operations-Token` or `Authorization: Bearer <operations-token>` for `/metrics`, any configured metrics alias, Swagger if temporarily enabled in production, and `/api/v1/media/*` / `/api/v1/events/*` operator endpoints.

The complete production configuration, alert, rollout, rotation, backup, and restore procedures live in [production-operations.md](production-operations.md).
- Treat `/api/v1/media/*` diagnostics and drain routes as operator-only even though some health routes stay public for orchestrators.
- `GET /api/v1/media/diagnostics/node` is the main runtime truth source for staged rollout checks. Use it to confirm `trafficReady`, derived rollout alerts, TURN URI hygiene, public URL shape, and pipe advertise IP shape before blaming browsers or ingress.
- `GET /api/v1/events/diagnostics/summary` is the runtime truth source for eventing backlog fairness, per-adapter skew, dispatch concurrency, lease expiry, backlog aging, hottest-lane concentration, and frozen snapshot mix.
- Keep Swagger disabled in production unless you have an explicit operational reason to expose it.

## Observability

Prometheus scrapes backend `/metrics`. Grafana provisions a starter dashboard with room, participant, RTP forwarding, pipe, worker, and cluster-health panels.

## P2 CMS publication and release procedure

Versioned publication requires a MongoDB **replica set** or mongos with transactions; standalone MongoDB is suitable only for flows that do not publish CMS pages. Provision and verify the deployment's replica set before enabling publication. The existing local acceptance service creates its own single-member test replica set, not a production topology.

After building contracts/backend and reviewing the database target, provide `MONGODB_URI` or `MONGODB_URI_FILE` from the deployment's secret store and run `npm run setup:cms` (append `-- --allow-remote` only for an explicitly reviewed remote target). It creates CMS collections and indexes without replacing content or rewriting publication history. Repeat it and verify documents/counts are unchanged. The script refuses a standalone target and prints no connection credentials. Resolve duplicate-index conflicts with an approved data repair rather than deletion.

Deploy the backend and admin client together: saves update a working copy and explicit publication atomically archives it and changes the public snapshot. Legacy published content remains visible and receives numbered history on the next explicit publication. There is no retrospective legal approval or fabricated old version. Custom public pages are served at `/pages/:slug`.

Before rollout, complete [release checks, rollback, escalation and independent signoff](release-checklist.md), review [P2 behavior and external proof](p2-release-readiness.md), and verify the [generated environment inventory](environment-reference.md). `npm run release:check` detects stale inventory/missing documentation; it does not approve deployment. Roll back only to a compatible build preserving published snapshots and private drafts. Keep additive history/indexes; use restore-to-draft plus explicit publish to reverse a content change.

## Account settings and billing

Follow [account settings](account-settings.md) and [customer billing](customer-billing.md) for session compatibility, verified email, provider linking and purchaser-owned documents. Build and run `npm run setup:account-settings` on the reviewed MongoDB replica set before enabling SMTP in the new build. Deploy stable-session and versioned full-token refresh-hash support to all backend nodes together; retain it in rollback builds. Saved billing defaults are additive and never rewrite issued fiscal documents.

## English support, CMS media and promotion commerce

Follow [product expansion](product-expansion.md) for role boundaries, persisted media, promotion plan setup, dedicated Stripe webhooks and rollback. Run `npm run setup:cms` and `npm run setup:promotions` on the reviewed replica set before enabling promotion purchases. Keep `PROMOTIONS_ENABLED=false` until merchant invoice/tax configuration and Stripe test-mode acceptance are complete. Online promotion orders have their own invoice/credit links in `/teacher/promotions` and `/promotion-commerce`; legacy manual campaigns remain available.

## Desktop download hosting

Follow [desktop distribution](desktop-distribution.md) for protected signing environments and the four-target release bundle. Mount only the reviewed publication web root read-only at `/srv/desktop-distribution` on the frontend static server. Mount its catalogue read-only on the backend and configure `DESKTOP_RELEASE_MANIFEST` plus `DESKTOP_DOWNLOAD_ORIGINS`. Without them `/download` displays an unpublished state. Publishing installers/update feeds and performing native signed upgrade acceptance are separate release operations.
