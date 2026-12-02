# Lab 8 - Prometheus, Alertmanager and Grafana for buildbeacon

This lab reuses the lab7 application, images and Jenkins pipeline, and adds the observability
layer around them: Prometheus scrapes the application and the cluster, Alertmanager routes
the alerts, and Grafana renders two provisioned dashboards.

The app is still `buildbeacon`, the service that reports which CI build is serving your
request. The only application change is real Prometheus instrumentation: request counters,
a latency histogram and an in-flight gauge, alongside the existing build identity gauges.

| Piece | What it demonstrates |
| --- | --- |
| `src/metrics.ts` | Dependency-free Prometheus counters and histograms, bounded label cardinality |
| `k8s/monitoring/` | Hand-written Prometheus, Alertmanager, Grafana, kube-state-metrics and node-exporter manifests |
| `k8s/monitoring/02-prometheus-config.yaml` | Kubernetes service discovery, scrape jobs and application alert rules |
| `k8s/monitoring/dashboards/` | Two Grafana dashboards, provisioned from JSON in git |
| `Jenkinsfile` | The lab7 pipeline plus an `Observe` stage that asks Prometheus what it is scraping |
| `scripts/check-monitoring.sh` | Post-deploy gate: the target is up and the scraped build number is the one just shipped |
| `scripts/load.sh` | Small traffic generator, because a dashboard with no traffic proves nothing |
| `automation/capture.mjs` | The evidence run, including Playwright screenshots of all four UIs |

## Architecture

```text
kind cluster lab8
├── cicd
│   ├── jenkins                 Deployment + PVC, configuration as code
│   └── build pod (per build)   bun agent + rootless BuildKit + jnlp
├── lab8
│   └── buildbeacon             Deployment, 2 replicas, pinned image digest
└── monitoring
    ├── prometheus              scrape, evaluate rules, store 12h
    ├── alertmanager            group, inhibit and display alerts
    ├── grafana                 provisioned Prometheus datasource + 2 dashboards
    ├── kube-state-metrics      Deployment, pod and restart metrics
    └── node-exporter           host CPU, memory and filesystem metrics
```

Scrape path:

```text
buildbeacon pods :8080/metrics   (annotated prometheus.io/scrape=true)
        |
        v
Prometheus :9090  --  alert rules  -->  Alertmanager :9093
        |
        v
Grafana :3000  (datasource uid prometheus, dashboards from ConfigMaps)
```

## Ports

| UI | URL | Credential |
| --- | --- | --- |
| Jenkins | <http://localhost:30080> | `admin` / `admin` |
| buildbeacon | <http://localhost:30081> | none |
| Prometheus | <http://localhost:30090> | none |
| Grafana | <http://localhost:30092> | `admin` / `admin`, anonymous Viewer |
| Alertmanager | <http://localhost:30093> | none |

## Run it

```sh
# 1. cluster + local registry
docker run -d --restart=always -p 127.0.0.1:5001:5000 --name kind-registry registry:2
kind create cluster --config kind/cluster.yaml
docker network connect kind kind-registry

# 2. platform images
docker build -t lab8/agent:1.0.0 agent/
docker build -t lab8/jenkins:1.0.0 jenkins/
kind load docker-image --name lab8 lab8/agent:1.0.0 lab8/jenkins:1.0.0

# 3. namespaces, then the monitoring stack
kubectl apply -f k8s/01-namespaces.yaml
kubectl apply -k k8s/monitoring
kubectl -n monitoring rollout status deploy/prometheus
kubectl -n monitoring rollout status deploy/alertmanager
kubectl -n monitoring rollout status deploy/grafana

# 4. controller
kubectl apply -f k8s/02-jenkins-rbac.yaml \
  -f k8s/03-agent-rbac.yaml -f k8s/04-jenkins.yaml
kubectl -n cicd rollout status deploy/jenkins
```

Jenkins is then on <http://localhost:30080>, the job `lab8-pipeline` is already configured,
and its deploy stage creates the application that Prometheus discovers automatically.

```sh
# trigger a build without the UI
curl -s -u admin:admin -X POST localhost:30080/job/lab8-pipeline/build
```

The pipeline runs:

```text
Checkout -> Install -> Verify (typecheck + tests, parallel) -> Build image -> Deploy ->
Smoke test -> Observe
```

`Observe` port-forwards Prometheus and runs `scripts/check-monitoring.sh`, which fails the
build unless:

- at least one `buildbeacon` target is `up`,
- the scraped `buildbeacon_build_number` is greater than zero,
- the scraped build number equals the build that just deployed,
- the four application alert rules are loaded.

A failed smoke test still rolls the Deployment back. A failed Observe stage fails the build
for the same reason: an app nobody can see is not deployed, in the sense that matters.

## Metrics

| Metric | Type | Labels | Used for |
| --- | --- | --- | --- |
| `buildbeacon_requests_total` | counter | `method`, `route`, `status` | traffic, error ratio, status breakdown |
| `buildbeacon_request_duration_seconds` | histogram | `method`, `route` | p50, p95 and p99 latency |
| `buildbeacon_in_flight_requests` | gauge | - | concurrent work |
| `buildbeacon_up` | gauge | - | liveness of the process |
| `buildbeacon_build_number` | gauge | - | which CI build is serving |
| `buildbeacon_build_info` | gauge | `build`, `sha`, `environment`, `built_by` | build identity in dashboards |
| `buildbeacon_uptime_seconds` | gauge | - | process uptime |

`route` is normalised to the fixed set of endpoints, with everything else labelled `other`.
That is deliberate: an unbounded path label is the standard way to take Prometheus down.

## Alerts

| Alert | Expression | Severity | For |
| --- | --- | --- | --- |
| `BuildbeaconDown` | `absent(up{job="buildbeacon"} == 1)` | critical | 1m |
| `BuildbeaconHighErrorRate` | 5xx rate / total rate > 5% | warning | 2m |
| `BuildbeaconHighLatency` | p95 request duration > 500ms | warning | 2m |
| `BuildbeaconDeploymentUnavailable` | available replicas < 1 | critical | 1m |
| `BuildbeaconPodRestarting` | restart increase in 15m > 0 | warning | 5m |
| `MonitoringTargetDown` | `up{job=~...} == 0` for an exporter | warning | 5m |

The alerting path is exercised for real in the evidence run: the Deployment is scaled to
zero, Prometheus fires the two critical alerts, Alertmanager groups and displays them, then
the Deployment is restored and the alerts resolve.

## Dashboards

Both dashboards are provisioned from JSON, so they cannot drift from git.

`buildbeacon / Application` (uid `buildbeacon-app`):

- request rate, 5xx ratio, p95 latency, serving build number,
- request rate by route, response status breakdown, per-pod traffic,
- p50/p95/p99 latency,
- available replicas, container restarts, in-flight requests, firing alerts,
- scrape targets table.

`lab8 / Cluster and containers` (uid `lab8-cluster`):

- node CPU and memory,
- lab8 pod CPU and memory, network receive,
- pod count, restart count, node readiness.

## Evidence

Run the whole lab and capture every screenshot (the cluster is torn down at the end unless
`KEEP_CLUSTER=1`):

```sh
bun automation/capture.mjs
# or, to keep the stack running and browse it afterwards:
KEEP_CLUSTER=1 bun automation/capture.mjs
```

The capture writes `screenshots/*.png` and `output/steps.json`. Browser screenshots included:

- Jenkins job and the green build with its stage view,
- Prometheus targets, alert rules and firing alerts,
- Grafana application and cluster dashboards, before and during the outage,
- Alertmanager with the routed firing alert.

## Teardown

```sh
kind delete cluster --name lab8
docker rm -f kind-registry
```

## Notes

- Prometheus storage is `emptyDir` with 12h retention. This is a lab, not a long-term store.
- Alertmanager's receiver is intentionally empty. Alerts are visible in its UI and API; no
  email or Slack integration is configured, so no credential is needed to reproduce the lab.
- Grafana, Prometheus and Alertmanager all run as non-root, with a read-only root filesystem
  and all capabilities dropped.
- The Jenkins agent may read the monitoring namespace and create a port-forward. It cannot
  create or delete anything there.
