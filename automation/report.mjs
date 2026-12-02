// Builds report/lab8-report.html and output/lab8-report.pdf from the captured screenshots.
// Usage: bun automation/report.mjs
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const OUT = path.join(ROOT, "output");
const steps = JSON.parse(fs.readFileSync(path.join(OUT, "steps.json"), "utf8")).steps;
const byId = Object.fromEntries(steps.map((s) => [s.id, s]));

const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function code(file, from, to) {
  const lines = fs.readFileSync(path.join(ROOT, file), "utf8").split("\n").slice(from - 1, to);
  return `<pre class="code"><span class="path">${file}${from > 1 ? `:${from}` : ""}</span>\n${esc(lines.join("\n"))}</pre>`;
}

let figN = 0;
const used = [];
function fig(id, caption) {
  const step = byId[id];
  if (!step) throw new Error(`missing screenshot for step "${id}"`);
  figN++;
  used.push(id);
  return `<figure>
    <img src="../screenshots/${step.screenshot}" alt="${esc(step.title)}" />
    <figcaption><b>Figure ${figN}</b> - ${caption}</figcaption>
  </figure>`;
}

const projectTree = `lab8-promethus
├── Jenkinsfile                    # lab7 pipeline + the Observe stage
├── Dockerfile                     # the app image, unchanged from lab7
├── src
│   ├── server.ts                  # routes, and the instrumentation wrapper
│   ├── metrics.ts                 # counters, histogram and gauges, no dependency
│   ├── info.ts                    # build identity
│   └── ui.ts                      # the page the app renders
├── test/app.test.ts               # includes the metrics assertions
├── jenkins
│   ├── Dockerfile                 # controller image
│   ├── plugins.txt                # pinned plugin set
│   └── casc/jenkins.yaml          # admin, cloud, the lab8-pipeline job
├── agent/Dockerfile               # build agent: bun, git, kubectl, envsubst
├── k8s
│   ├── 01-namespaces.yaml         # cicd + lab8 + monitoring
│   ├── 02-jenkins-rbac.yaml       # controller identity
│   ├── 03-agent-rbac.yaml         # deploy in lab8, read + port-forward in monitoring
│   ├── 04-jenkins.yaml            # controller Deployment, PVC, Service
│   ├── app                        # deployment.yaml (annotated) + service.yaml
│   └── monitoring                 # kustomization + 7 manifests + 2 dashboards
├── kind/cluster.yaml              # five NodePorts
├── scripts
│   ├── smoke.sh                   # proves the deploy landed
│   ├── check-monitoring.sh        # proves Prometheus sees the deploy
│   └── load.sh                    # traffic for the dashboards
└── automation                     # capture.mjs, report.mjs, terminal.html`;

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Lab 8 - Prometheus, Alertmanager and Grafana for a CI-built application</title>
<style>
  @page { size: A4 landscape; margin: 14mm 13mm 15mm; }
  * { box-sizing: border-box; }
  html { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body {
    margin: 0; color: #111827; background: #fff;
    font: 10.4pt/1.6 "Helvetica Neue", -apple-system, "Segoe UI", Inter, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  h1, h2, h3 { letter-spacing: -0.015em; }
  h2 { font-size: 16pt; margin: 0 0 3mm; padding-bottom: 2mm; border-bottom: 1.2pt solid #111827; break-after: avoid; }
  h3 { font-size: 9.2pt; text-transform: uppercase; letter-spacing: .1em; color: #0f766e; margin: 5mm 0 1.5mm; break-after: avoid; }
  p { margin: 0 0 2.6mm; max-width: 232mm; }
  ul, ol { margin: 0 0 2.6mm; padding-left: 5mm; max-width: 232mm; }
  li { margin-bottom: 1mm; }
  code { font: 9pt Menlo, "SF Mono", monospace; background: #f1f5f9; padding: .4mm 1.2mm; border-radius: 1mm; }
  .code {
    background: #0d1117; color: #d6deeb; border-radius: 2mm; padding: 3mm 3.6mm;
    font: 7.2pt/1.42 Menlo, "SF Mono", monospace; white-space: pre; overflow: hidden;
    margin: 2mm 0 3mm; break-inside: avoid;
  }
  .code .path { color: #6e7681; }
  figure { margin: 3mm 0 5mm; break-inside: avoid; }
  figure img { display: block; margin: 0 auto; width: auto; height: auto; max-width: 100%; max-height: 162mm; border: 1px solid #dbe2ea; border-radius: 2mm; }
  figcaption { font-size: 8.4pt; color: #5b6577; margin-top: 1.6mm; }
  figcaption b { color: #111827; }
  .section { margin-top: 9mm; }
  .section.start-page { break-before: page; }
  .lede { font-size: 11.2pt; color: #374151; }
  .kicker { font: 8.5pt Menlo, monospace; text-transform: uppercase; letter-spacing: .16em; color: #0f766e; margin-bottom: 2mm; break-after: avoid; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 8mm; }
  table { width: 100%; border-collapse: collapse; font-size: 8.9pt; margin: 2mm 0 4mm; break-inside: avoid; }
  th { text-align: left; background: #f8fafc; border-bottom: 1.1pt solid #cbd5e1; padding: 2mm 2.4mm; font-weight: 600; }
  td { border-bottom: .6pt solid #eef2f7; padding: 1.9mm 2.4mm; vertical-align: top; }
  td code { background: none; padding: 0; font-size: 8.4pt; color: #0f766e; }
  .card { border: 1px solid #e5e7eb; border-radius: 2.5mm; padding: 4mm 4.5mm; background: #fcfdff; }
  .note { border-left: 2.5pt solid #0f766e; background: #f2fbf9; padding: 2.6mm 4mm; margin: 2mm 0 4mm; font-size: 9.6pt; }
  .warn { border-left: 2.5pt solid #d97706; background: #fffbeb; padding: 2.6mm 4mm; margin: 2mm 0 4mm; font-size: 9.6pt; }
  .do { border-left: 2.5pt solid #15803d; background: #f4fbf5; padding: 2.6mm 4mm; margin: 2mm 0 4mm; font-size: 9.6pt; }
  .dont { border-left: 2.5pt solid #b91c1c; background: #fef5f5; padding: 2.6mm 4mm; margin: 2mm 0 4mm; font-size: 9.6pt; }
  .opening { break-after: page; }
  .opening h1 { font-size: 23pt; margin: 0 0 8mm; }
  .opening ul { font-size: 12pt; line-height: 1.8; }
  .diagram { width: 100%; margin: 2mm 0 4mm; }
  .kv { font: 8.6pt Menlo, monospace; color: #374151; }
</style>
</head>
<body>

<div class="opening">
  <h1>Observability for a CI-built application: Prometheus, Alertmanager and Grafana</h1>
  <ul>
    <li>The lab7 pipeline, its agent pod and its cluster, unchanged</li>
    <li>Real Prometheus instrumentation in the application: counters, a histogram, gauges</li>
    <li>Discovery by pod annotation, so the next pipeline run needs no manifest edit</li>
    <li>Six alert rules, routed and grouped by Alertmanager</li>
    <li>Two Grafana dashboards provisioned from JSON in git</li>
    <li>An <code>Observe</code> stage that fails the build when Prometheus is not scraping the build it just shipped</li>
    <li>One real outage, captured while the alert was firing and again after it resolved</li>
  </ul>
</div>

<div class="section">
  <div class="kicker">Section 1</div>
  <h2>What this lab adds, and what it refuses to change</h2>
  <p class="lede">Lab 7 answered "which build is running". This lab answers the next question: "is it healthy, and would anyone notice if it stopped being healthy". The application, the Dockerfile, the agent image, the controller image and the pipeline stages are all carried over. What is new is a metrics layer inside the app, a monitoring namespace beside it, and one extra stage at the end of the pipeline.</p>

  <div class="two">
    <div>
      <h3>The four moves</h3>
      <ul>
        <li><b>The app exposes metrics</b> on the <code>/metrics</code> route it already had, now with request, latency and concurrency data.</li>
        <li><b>Prometheus discovers pods</b> by annotation, so a rolling update changes targets without touching configuration.</li>
        <li><b>Alertmanager groups the alerts</b> and holds the routing policy, which is where silencing and inhibition live.</li>
        <li><b>Grafana reads Prometheus</b> with a provisioned datasource and provisioned dashboards, so the UI has no state worth losing.</li>
      </ul>
    </div>
    <div>
      <h3>Why not Helm</h3>
      <p>The usual answer is <code>kube-prometheus-stack</code>. That chart installs dozens of CRDs, a Prometheus Operator, several recording-rule groups and a Grafana with dashboards you did not write. It is the right answer for a platform team operating many clusters.</p>
      <p>It is the wrong answer for a lab whose point is that you can read every line. Here the manifests are seven files, applied with <code>kubectl apply -k</code>, and there is no CRD anywhere. Everything in this document is something you could change and re-apply in one command.</p>
    </div>
  </div>

  <h3>Topology</h3>
  <svg class="diagram" viewBox="0 0 1000 300" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <marker id="a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
        <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
      </marker>
      <style>
        .b { fill: #fff; stroke: #cbd5e1; stroke-width: 1.2; }
        .t { font: 11px Menlo, monospace; fill: #0f172a; }
        .s { font: 9.5px Menlo, monospace; fill: #64748b; }
        .h { font: 10px Menlo, monospace; fill: #0f766e; letter-spacing: .1em; }
        .l { stroke: #64748b; stroke-width: 1.2; fill: none; marker-end: url(#a); }
      </style>
    </defs>

    <rect x="20" y="24" width="290" height="252" rx="12" fill="#fbfdff" stroke="#94a3b8" stroke-dasharray="6 5" />
    <text class="h" x="36" y="46">NS lab8</text>

    <rect class="b" x="40" y="62" width="250" height="86" rx="8" fill="#f4fbf9" stroke="#0f766e" />
    <text class="t" x="56" y="84">buildbeacon pod</text>
    <text class="s" x="56" y="102">:8080/metrics</text>
    <text class="s" x="56" y="120">prometheus.io/scrape=true</text>
    <text class="s" x="56" y="138">2 replicas, by digest</text>

    <rect class="b" x="40" y="168" width="250" height="86" rx="8" />
    <text class="t" x="56" y="190">Jenkins build pod</text>
    <text class="s" x="56" y="208">deploy + smoke + observe</text>
    <text class="s" x="56" y="226">read + port-forward only</text>
    <text class="s" x="56" y="244">in monitoring</text>

    <rect x="390" y="24" width="590" height="252" rx="12" fill="#fbfdff" stroke="#94a3b8" stroke-dasharray="6 5" />
    <text class="h" x="406" y="46">NS monitoring</text>

    <rect class="b" x="410" y="62" width="150" height="80" rx="8" />
    <text class="t" x="424" y="84">prometheus</text>
    <text class="s" x="424" y="102">scrape, rules, 12h</text>
    <text class="s" x="424" y="120">:30090</text>

    <rect class="b" x="410" y="168" width="150" height="80" rx="8" />
    <text class="t" x="424" y="190">alertmanager</text>
    <text class="s" x="424" y="208">route, group, inhibit</text>
    <text class="s" x="424" y="226">:30093</text>

    <rect class="b" x="590" y="62" width="150" height="80" rx="8" />
    <text class="t" x="604" y="84">grafana</text>
    <text class="s" x="604" y="102">2 dashboards</text>
    <text class="s" x="604" y="120">:30092</text>

    <rect class="b" x="590" y="168" width="150" height="80" rx="8" />
    <text class="t" x="604" y="190">ksm / node-exporter</text>
    <text class="s" x="604" y="208">object state, host</text>
    <text class="s" x="604" y="226">no NodePort</text>

    <rect class="b" x="800" y="62" width="150" height="80" rx="8" />
    <text class="t" x="814" y="84">browser</text>
    <text class="s" x="814" y="102">:30090</text>
    <text class="s" x="814" y="120">:30092 :30093</text>

    <path class="l" d="M 292 105 L 406 100" />
    <path class="l" d="M 486 144 L 486 166" />
    <path class="l" d="M 562 102 L 588 102" />
    <path class="l" d="M 664 144 L 664 166" />
    <path class="l" d="M 562 106 L 648 130 L 800 110" />
    <path class="l" d="M 292 210 L 406 208" />
  </svg>
</div>

<div class="section">
  <div class="kicker">Section 2</div>
  <h2>Instrumenting the app without a client library</h2>
  <p class="lede">The application had a <code>/metrics</code> route before this lab, but it only reported build identity. That is a useful gauge and a useless dashboard: it never changes, so every panel drawn from it is a flat line. What is needed is request volume, latency and failure rate, which means a counter, a histogram and a gauge, and the discipline to keep the label set bounded.</p>

  <div class="two">
    <div>
      <h3>Why hand-written, not <code>prom-client</code></h3>
      <p>The exposition format is a text protocol with four line types. For a service with five routes and no runtime metrics of interest, a client library is a dependency, a registry and a build step to produce about eighty lines of output. The whole implementation is 129 lines including comments and it has no dependencies, which matters because the image is the thing being measured.</p>
      <p>What you give up is the ecosystem: no default process metrics, no automatic runtime collection, no shared registry across libraries. For this app that is a fair trade; for a Node service with a dozen instrumented libraries it would not be.</p>
    </div>
    <div>
      <h3>The registry is per instance</h3>
      ${code("src/metrics.ts", 29, 54)}
      <p style="font-size:9pt;color:#4b5563">Creating the registry inside the factory rather than at module scope is what makes the tests honest: two apps in one process get two independent counters instead of sharing whatever the previous test recorded.</p>
    </div>
  </div>

  <h3>The histogram, and the decision that matters</h3>
  <div class="two">
    <div>
      ${code("src/metrics.ts", 55, 70)}
      <p>Buckets are chosen around the range this service actually lives in. A default histogram with buckets up to ten seconds would put every request in the first bucket and make the p95 panel a straight line at the bucket boundary.</p>
    </div>
    <div>
      <h3>Counting into buckets</h3>
      ${code("src/metrics.ts", 94, 117)}
      <p>Bucket counts are stored non-cumulative and accumulated at render time, which is the opposite of what the exposition format shows. Keeping the stored form non-cumulative means the rendering loop is the only place that has to reason about cumulative sums.</p>
    </div>
  </div>

  ${fig("app-metrics", "The live endpoint. Six request series, a histogram with explicit buckets, and the build identity gauges that lab7 already had. This is the whole contract with Prometheus.")}

  <div class="note"><b>Cardinality is the design constraint, not an afterthought.</b> The <code>route</code> label comes from a fixed set of five paths; anything else is labelled <code>other</code>. Labelling by raw <code>url.pathname</code> is how a service with a 404 page takes down its own monitoring: every bot request for <code>/.env</code> or <code>/wp-login.php</code> creates a new time series, and Prometheus keeps them all in memory.</div>
</div>

<div class="section">
  <div class="kicker">Section 3</div>
  <h2>Prometheus finds the app; the app does not tell Prometheus where it is</h2>
  <p class="lede">The single most common way a monitoring setup rots is a static target list. It is correct on the day it is written, and wrong from the first rolling update, when pods get new IPs and the old ones disappear. This lab uses pod discovery and one annotation, so the pipeline's deploy stage is the only thing that needs to know a new pod exists.</p>

  ${fig("monitoring-stack", "The whole monitoring namespace, applied from one kustomization and rolled out in order: Prometheus, Alertmanager, Grafana, kube-state-metrics and node-exporter. Five Deployments and a DaemonSet, no CRDs.")}

  <div class="two">
    <div>
      <h3>The annotation on the Deployment</h3>
      ${code("k8s/app/deployment.yaml", 25, 34)}
      <p style="font-size:9pt;color:#4b5563">Three annotations, no ServiceMonitor, no CRD. The Deployment that the pipeline already applied now describes how to scrape itself.</p>
    </div>
    <div>
      <h3>The scrape job that consumes it</h3>
      ${code("k8s/monitoring/02-prometheus-config.yaml", 38, 66)}
    </div>
  </div>

  <p>The relabel rules are worth reading in order. <code>keep</code> drops every pod without the annotation, which is what stops Prometheus from scraping the Jenkins agent. The address rewrite joins pod IP and annotated port into the <code>ip:port</code> form Prometheus needs. The last four rules copy Kubernetes metadata onto the series as labels, which is what lets the dashboards filter by <code>pod</code> and <code>node</code> and lets the alerts carry a namespace.</p>

  ${fig("monitoring-targets", "Before the app exists, Prometheus is already discovering the cluster. The five exporter jobs are up; buildbeacon has no targets because the pipeline has not run yet. This is the state a monitoring stack should be in before its first application arrives.")}
  ${fig("prometheus-targets", "After a deploy: three buildbeacon targets, one per pod plus the scrape of the Service through the port-forward. Every health field is up.")}
  ${fig("prometheus-targets-ui", "The same data in the Prometheus UI, which is what you open at 3am when a dashboard panel says No data.")}
</div>

<div class="section">
  <div class="kicker">Section 4</div>
  <h2>Six rules, and the difference between a symptom and a cause</h2>
  <p class="lede">An alert that fires on a cause is actionable. An alert that fires on every possible cause is noise. The rules here split along that line: two critical alerts say the service is gone, one says the deployment is empty, and three cover the symptoms a live service can still exhibit.</p>

  <table>
    <tr><th style="width:52mm">Alert</th><th style="width:60mm">Expression</th><th style="width:18mm">Severity</th><th>What it actually means</th></tr>
    <tr><td><code>BuildbeaconDown</code></td><td><code>absent(up{job="buildbeacon"} == 1)</code></td><td>critical</td><td>No target has reported up for a minute. <code>absent()</code> is deliberate: a plain <code>up == 0</code> cannot fire when the scrape config itself is broken and the series do not exist at all.</td></tr>
    <tr><td><code>BuildbeaconDeploymentUnavailable</code></td><td><code>kube_deployment_status_replicas_available &lt; 1</code></td><td>critical</td><td>The Deployment has nothing ready. It is the same outage seen from the orchestrator rather than from the scrape path, which is why the two together tell you whether the pods are gone or merely undiscovered.</td></tr>
    <tr><td><code>BuildbeaconHighErrorRate</code></td><td>5xx rate / total rate &gt; 5%</td><td>warning</td><td>The service is up and failing requests. <code>clamp_min</code> on the denominator stops a divide-by-zero when traffic stops at the same moment the errors start.</td></tr>
    <tr><td><code>BuildbeaconHighLatency</code></td><td><code>histogram_quantile(0.95, ...) &gt; 0.5</code></td><td>warning</td><td>p95 above 500ms, which for this app means something structural is wrong, not a slow request.</td></tr>
    <tr><td><code>BuildbeaconPodRestarting</code></td><td><code>increase(restarts[15m]) &gt; 0</code></td><td>warning</td><td>A crash loop that has not yet exhausted its replicas. This is the alert that fires before the outage, not during it.</td></tr>
    <tr><td><code>MonitoringTargetDown</code></td><td><code>up{job=~"..."} == 0</code></td><td>warning</td><td>Prometheus itself lost a target. Without this rule, a broken exporter looks exactly like a healthy cluster.</td></tr>
  </table>

  <div class="two">
    <div>
      <h3>The <code>absent()</code> rule</h3>
      ${code("k8s/monitoring/02-prometheus-config.yaml", 133, 149)}
    </div>
    <div>
      <h3>Alertmanager holds the policy</h3>
      ${code("k8s/monitoring/04-alertmanager.yaml", 9, 29)}
      <p style="font-size:9pt;color:#4b5563">The receiver is empty on purpose. Alerts are visible in the UI and the API; nothing is emailed. Inhibition is the part that earns its keep: a critical service alert suppresses the warnings for the same service, so one outage produces one page, not four.</p>
    </div>
  </div>

  ${fig("prometheus-alerts-ui", "All six rules loaded and inactive, grouped by the file they came from. The group name is the file's first line of defence when a rule silently fails to parse.")}
</div>

<div class="section">
  <div class="kicker">Section 5</div>
  <h2>Grafana with no state worth losing</h2>
  <p class="lede">A Grafana whose dashboards were clicked into existence is a Grafana you cannot rebuild. Here the datasource and both dashboards are ConfigMaps generated from files in the repository, mounted into the container, and watched by the provisioning subsystem every thirty seconds. Change the JSON, re-apply, and the dashboard changes.</p>

  <div class="two">
    <div>
      <h3>Provisioning, from the kustomization</h3>
      ${code("k8s/monitoring/kustomization.yaml", 1, 31)}
    </div>
    <div>
      <h3>Anonymous read, authenticated write</h3>
      ${code("k8s/monitoring/07-grafana.yaml", 34, 57)}
      <p style="font-size:9pt;color:#4b5563">Anonymous Viewer is what makes the evidence capture and a shared screen work without a credential. The admin account still exists for edits, and sign-up is off.</p>
    </div>
  </div>

  <div class="note"><b>The generated ConfigMaps need <code>kubectl apply -k</code>.</b> The kustomization renders the two dashboard JSON files into a ConfigMap with <code>disableNameSuffixHash</code>, so <code>kubectl apply -f k8s/monitoring/</code> would apply the source manifests without either dashboard. That is a real difference between the two commands, and the only one in this lab.</div>

  ${fig("grafana-app", "The application dashboard under live traffic from the load generator: 7 requests per second, status breakdown, per-route rate, p50/p95/p99, replicas, restarts, in-flight requests and the scrape targets. The serving build panel reads 2, which is the build the pipeline deployed.")}
  ${fig("grafana-cluster", "The cluster dashboard: node CPU and memory from node-exporter, per-pod CPU and memory from cAdvisor, pod count and restart count from kube-state-metrics. Three exporters, one screen, no query written by hand in the UI.")}
</div>

<div class="section">
  <div class="kicker">Section 6</div>
  <h2>The pipeline gains one stage, and it is a gate</h2>
  <p class="lede">A deploy is not finished when <code>rollout status</code> returns. It is finished when the service answers, and for an observable system there is a third condition: when the monitoring system can see the thing that answered. That is what the <code>Observe</code> stage asserts, and it fails the build when the answer is no.</p>

  <div class="two">
    <div>
      <h3>The stage</h3>
      ${code("Jenkinsfile", 247, 264)}
    </div>
    <div>
      <h3>The check it runs</h3>
      ${code("scripts/check-monitoring.sh", 24, 45)}
    </div>
  </div>

  <p>The check is deliberately four assertions rather than one. "Prometheus is up" is not interesting. "At least one target is up" catches the pod that is running but not annotated. "The scraped build number is greater than zero" catches a scrape that reaches a pod built locally. "The scraped build number equals the build that just deployed" catches the case that matters most: a rollout that reported success while the old pods kept serving traffic, which no Kubernetes condition will ever tell you about.</p>

  ${fig("build-trigger", "A build triggered through the API with a crumb and a session cookie, and the three-container agent pod that appeared for it. The pod template is still in the Jenkinsfile, exactly as in lab7.")}
  ${fig("jenkins-ready", "Configuration as code, unchanged from lab7 except for the job name and repository URL. The job exists before the first build because the YAML declares it, and anonymous read still returns 403.")}
  ${fig("build-green", "A green run including Observe. The final line is the assertion, not a status: three targets up, scraping build 2, four application rules loaded.")}
  ${fig("jenkins-ui", "The stage view, which is where the pipeline's shape is actually legible. Build 1 failed in red at Observe and build 2 is green in every column, including the 1s Observe stage that now waits for discovery instead of assuming it.")}
  ${fig("jenkins-build-ui", "The same build in the controller, stage view across the top. Observe sits after Smoke test because it depends on the deploy that Smoke test proved.")}
</div>

<div class="section">
  <div class="kicker">Section 7</div>
  <h2>An outage on purpose, measured end to end</h2>
  <p class="lede">An alerting setup that has never fired is a hypothesis. So the evidence run performs the outage: the Deployment is scaled to zero, which removes every pod and therefore every scrape target. That is a real failure, not a synthetic series injected into Prometheus, and it exercises the whole path from kubelet to Alertmanager.</p>

  <table>
    <tr><th style="width:34mm">Moment</th><th>What the system does</th><th style="width:42mm">What it proves</th></tr>
    <tr><td>t+0</td><td><code>kubectl scale --replicas=0</code>. Pods terminate, endpoints empty.</td><td>The condition is real, and it is the same one a failed rollout produces.</td></tr>
    <tr><td>t+1m</td><td><code>BuildbeaconDeploymentUnavailable</code> fires, from kube-state-metrics. <code>BuildbeaconDown</code> has not fired yet, because <code>absent()</code> waits for the series to disappear.</td><td>Two independent views of the same outage, staggered by their <code>for:</code> durations.</td></tr>
    <tr><td>t+3m</td><td><code>BuildbeaconDown</code> fires once the stale series age out. Alertmanager groups both under <code>alertname</code> and shows them active.</td><td>Discovery, rule evaluation, alert delivery and UI all work under failure.</td></tr>
    <tr><td>restore</td><td>Two replicas return, scrapes resume, both alerts go inactive and the UI shows them resolved.</td><td>The recovery path is as observable as the failure.</td></tr>
  </table>

  ${fig("break-the-app", "Scaling to zero, then waiting for the alert rather than assuming it. Only the Deployment alert is firing at this point, which is the timing described above.")}
  ${fig("prometheus-firing", "Both critical alerts firing in Prometheus, with the three warning rules still inactive. This is the page an operator would be looking at.")}
  ${fig("alertmanager-firing", "Alertmanager with the grouped alerts: alertname, namespace and service as labels, grouped exactly as the route declares.")}
  ${fig("grafana-firing", "The same outage in the dashboard. The firing-alerts panel and the replica count tell the story without a single query being typed.")}
  ${fig("restore", "The Deployment restored, the alerts resolved, and the alert history still queryable in Prometheus.")}
</div>

<div class="section">
  <div class="kicker">Section 8</div>
  <h2>The monitoring system is not a second way into the cluster</h2>
  <p class="lede">Prometheus needs to read pods, services, endpoints, nodes and a handful of cluster-scoped objects. That is a lot of read access, and it is the kind of access that gets granted with a ClusterRole and forgotten. The pipeline needs exactly two things in the monitoring namespace: read, and the ability to open a port-forward.</p>

  <div class="two">
    <div>
      <h3>What the agent gets in <code>monitoring</code></h3>
      ${code("k8s/03-agent-rbac.yaml", 71, 85)}
      <p style="font-size:9pt;color:#4b5563">No create, no delete, no exec, no secrets. The port-forward is a pod subresource, so it is granted separately and precisely.</p>
    </div>
    <div>
      <h3>What that buys</h3>
      <p>The standard escalation path in a Jenkins-on-Kubernetes install runs through the CI namespace: list pods, read the agent secret from a running pod's environment, connect to the controller as a trusted agent, then execute Groovy with controller credentials. The agent here has no permissions in <code>cicd</code> at all, and read-only in <code>monitoring</code>, so that path does not exist.</p>
      <p>The monitoring workloads themselves run non-root with a read-only root filesystem and all capabilities dropped. Prometheus needs its ServiceAccount token to scrape kubelet, which is why the token is mounted for it and for nothing else in the namespace.</p>
    </div>
  </div>

  ${fig("namespaces", "Three namespaces. The RBAC checks are asked of the API server rather than assumed: read in monitoring allowed, create denied, port-forward allowed by the namespaced Role, secrets in cicd denied.")}
</div>

<div class="section">
  <div class="kicker">Section 9</div>
  <h2>Troubleshooting: what this lab actually broke</h2>
  <p class="lede">Every row below happened while building this lab, in this order. Two of them are monitoring-specific traps worth knowing before you hit them.</p>

  <table>
    <tr><th style="width:56mm">Symptom</th><th>Cause</th><th>Fix</th></tr>
    <tr><td><code>Observe</code> fails with "alert rule BuildbeaconDown is not loaded", although <code>/alerts</code> is empty and Prometheus is healthy</td><td>The rule file was mounted at <code>/etc/prometheus/alerts.yml</code> but <code>rule_files</code> pointed at <code>/etc/prometheus/rules/*.yml</code>. Prometheus starts happily with a glob that matches nothing.</td><td>Point <code>rule_files</code> at the mounted path, and assert rule presence in the deploy gate rather than trusting the UI.</td></tr>
    <tr><td>All Grafana ConfigMaps land in <code>default</code>, Grafana cannot find them</td><td><code>kubectl apply -k</code> was rendering generated ConfigMaps without a namespace, because the generator was declared above the <code>namespace:</code> field in the kustomization.</td><td>Move <code>namespace: monitoring</code> above the generators, or set it inside each generator.</td></tr>
    <tr><td>kube-state-metrics crash loops with <code>dial tcp 10.96.0.1:443: i/o timeout</code></td><td>Its ClusterRole lacked <code>leases</code>, admission-registration and certificate-signing reads, and the client retried until it gave up.</td><td>Grant the discovery resources kube-state-metrics actually lists, not just the ones you remember.</td></tr>
    <tr><td>node-exporter never becomes ready</td><td>The probe was <code>httpGet /-/ready</code>, which node-exporter does not serve.</td><td>Probe the metrics port with a TCP check.</td></tr>
    <tr><td>On a cold cluster, <code>Observe</code> fails with "Prometheus returned no buildbeacon target" seconds after a successful rollout</td><td>The gate queried once. Prometheus had not completed discovery and the first scrape yet, so an empty result was treated as a permanent one. Build 1 in the stage view is this failure.</td><td>Poll the target assertions for a bounded window (120s) before failing, so "not yet" and "never" are distinguished.</td></tr>
    <tr><td>Whole cluster wedges: kube-proxy cannot start, pods never get IPs, CoreDNS not ready</td><td>The Docker host's <code>fs.inotify.max_user_instances</code> was 128, and kube-proxy exhausted it. This is a kind-on-Colima limit, not a manifest bug.</td><td>Raise it on the host and restart kube-proxy: <code>sysctl -w fs.inotify.max_user_instances=8192</code>.</td></tr>
    <tr><td>Grafana 5xx panel shows No data while the service is healthy</td><td>A ratio with no 5xx series has no numerator, so the expression returns nothing instead of zero.</td><td><code>... or vector(0)</code> on the ratio, and <code>clamp_min</code> on the denominator.</td></tr>
    <tr><td><code>POST /job/lab8-pipeline/build</code> returns 400 "Nothing is submitted"</td><td>The job declares a parameter, so it requires <code>buildWithParameters</code>.</td><td>Post to <code>buildWithParameters</code> with the parameter body, using the same cookie jar and crumb.</td></tr>
    <tr><td>First build fails at the rollback step</td><td>The failure handler called <code>rollout undo</code> on a Deployment at revision 1, where there is nothing to undo.</td><td>Guard the rollback on the revision annotation and exit cleanly when it is the first deploy.</td></tr>
  </table>
</div>

<div class="section">
  <div class="kicker">Section 10</div>
  <h2>Things worth doing, and things worth refusing</h2>
  <div class="two">
    <div>
      <h3>Do</h3>
      <div class="do"><b>Assert the deploy in the monitoring system.</b> A deploy gate that asks Prometheus "are you scraping the build I just shipped" catches the class of failure where Kubernetes says ready and the old pods keep serving.</div>
      <div class="do"><b>Bound your label cardinality in code.</b> A fixed route set, not <code>url.pathname</code>. This is cheaper than the Prometheus restart you would otherwise need later.</div>
      <div class="do"><b>Provision dashboards from git.</b> A dashboard in a ConfigMap can be reviewed, diffed and restored. A dashboard clicked into Grafana cannot.</div>
      <div class="do"><b>Use <code>absent()</code> for "is it gone" alerts.</b> <code>up == 0</code> cannot fire when the series do not exist, which is exactly when you most need it.</div>
      <div class="do"><b>Alert on symptoms and on absence, not on every cause.</b> One critical page per outage, with inhibition to keep the warnings quiet.</div>
      <div class="do"><b>Fire the alert on purpose, once, before you need it.</b> A rule that has never fired is a rule you have never tested.</div>
    </div>
    <div>
      <h3>Do not</h3>
      <div class="dont"><b>Do not scrape by static IP list.</b> It is wrong from the first rolling update.</div>
      <div class="dont"><b>Do not label by raw path or user ID.</b> That is how a service takes down its own monitoring.</div>
      <div class="dont"><b>Do not install the full operator stack to learn Prometheus.</b> Dozens of CRDs and dashboards you did not write make the system harder to reason about, not easier.</div>
      <div class="dont"><b>Do not grant the CI agent <code>cluster-admin</code> "just for the deploy".</b> Namespaced Role plus one port-forward permission is enough.</div>
      <div class="dont"><b>Do not leave Alertmanager's default receiver pointing at a webhook nobody owns.</b> An empty receiver that you check in the UI is honest; a dead webhook is a silent failure.</div>
      <div class="dont"><b>Do not trust a green pipeline without an observability assertion.</b> Rollout status is an opinion about ReplicaSets, not about the service.</div>
    </div>
  </div>
</div>

<div class="section start-page">
  <div class="kicker">Section 11</div>
  <h2>Takeaways</h2>
  <div class="two">
    <div>
      <h3>Five things worth remembering</h3>
      <ol>
        <li><b>Instrument at the boundary.</b> One wrapper around the request handler produced every panel on the dashboard: volume, latency, status and concurrency, from three primitives.</li>
        <li><b>Discovery beats configuration.</b> The annotation on the Deployment is the only thing the deploy stage has to carry, and it is already in the manifest the pipeline applies.</li>
        <li><b>Monitoring belongs in the pipeline, as a gate.</b> The Observe stage turns "the dashboards should show it" into a build that fails when they do not.</li>
        <li><b>The absence of a metric is an alert condition.</b> <code>absent()</code> is the difference between monitoring a service and monitoring a dashboard.</li>
        <li><b>Test the alert by causing the outage.</b> Scale to zero, watch the path from kubelet to Alertmanager, restore, watch it resolve. That is the only proof the alerting works.</li>
      </ol>
    </div>
    <div>
      <h3>Commands used in this lab</h3>
      <pre class="code"># cluster, registry, platform images
docker run -d -p 127.0.0.1:5001:5000 --name kind-registry registry:2
kind create cluster --config kind/cluster.yaml
docker network connect kind kind-registry
docker build -t lab8/agent:1.0.0 agent/
docker build -t lab8/jenkins:1.0.0 jenkins/
kind load docker-image --name lab8 lab8/agent:1.0.0 lab8/jenkins:1.0.0

# namespaces, then the monitoring stack
kubectl apply -f k8s/01-namespaces.yaml
kubectl apply -k k8s/monitoring
kubectl -n monitoring rollout status deploy/prometheus

# controller, then the pipeline
kubectl apply -f k8s/02-jenkins-rbac.yaml \\
  -f k8s/03-agent-rbac.yaml -f k8s/04-jenkins.yaml
curl -s -c jar -u admin:admin localhost:30080/crumbIssuer/api/json
curl -s -b jar -u admin:admin -H "Jenkins-Crumb: $CRUMB" \\
  -X POST localhost:30080/job/lab8-pipeline/buildWithParameters \\
  -d FORCE_SMOKE_FAILURE=false

# traffic, then the four UIs
./scripts/load.sh http://localhost:30081 600
open http://localhost:30080   # Jenkins
open http://localhost:30090   # Prometheus
open http://localhost:30092   # Grafana
open http://localhost:30093   # Alertmanager

# the outage, and the recovery
kubectl -n lab8 scale deploy/buildbeacon --replicas=0
kubectl -n lab8 scale deploy/buildbeacon --replicas=2</pre>
    </div>
  </div>
</div>

<div class="section">
  <div class="kicker">Section 12</div>
  <h2>Reproducing the lab</h2>
  <p class="lede">The repository is self-contained: the instrumented application, both platform images, the pipeline, the monitoring manifests, the two dashboards and the tooling that produced this document.</p>

  <div class="two">
    <div>
      <h3>Repository</h3>
      <pre class="code">${esc(projectTree)}</pre>
    </div>
    <div>
      <h3>From zero to the PDF</h3>
      <pre class="code"># 1. cluster + registry
docker run -d --restart=always -p 127.0.0.1:5001:5000 \\
  --name kind-registry registry:2
kind create cluster --config kind/cluster.yaml
docker network connect kind kind-registry

# 2. platform images
docker build -t lab8/agent:1.0.0 agent/
docker build -t lab8/jenkins:1.0.0 jenkins/
kind load docker-image --name lab8 \\
  lab8/agent:1.0.0 lab8/jenkins:1.0.0

# 3. namespaces and monitoring
kubectl apply -f k8s/01-namespaces.yaml
kubectl apply -k k8s/monitoring

# 4. controller
kubectl apply -f k8s/02-jenkins-rbac.yaml \\
  -f k8s/03-agent-rbac.yaml -f k8s/04-jenkins.yaml
kubectl -n cicd rollout status deploy/jenkins

# 5. run the pipeline, then the evidence
open http://localhost:30080        # admin / admin
bun automation/capture.mjs
bun automation/report.mjs</pre>
      <p style="font-size:9pt;color:#4b5563"><b>Capture pipeline.</b> <code>capture.mjs</code> runs each shell step in zsh and streams the real output into an xterm.js terminal inside headless Chromium, screenshotting the window. The four UIs are captured with Playwright at a 1600px viewport. <code>report.mjs</code> assembles the PNGs and this prose into an A4 landscape document with Chromium's PDF printer.</p>
    </div>
  </div>

  ${fig("environment", "The toolchain the evidence run was produced with.")}
  ${fig("project-layout", "One repository: the instrumented app, both platform images, the pipeline, the monitoring manifests and the dashboards.")}
  ${fig("kind-load", "The two platform images loaded into the node. The application image is not here, because the pipeline pushes it to the registry instead.")}
  ${fig("keep-cluster", "The end state, with the stack left running so it can be browsed: three namespaces, five monitoring pods, and the five URLs. Pass KEEP_CLUSTER=0 to tear it down instead.")}

  <div class="note"><b>Scope.</b> One node, one replica each of Prometheus, Alertmanager and Grafana, 12 hours of retention in an <code>emptyDir</code>, no TLS and a local admin credential. That is the right size for a lab and the wrong size for anything else. What transfers is the shape: instrumentation with bounded labels, discovery by annotation, rules separated into causes and symptoms, provisioned dashboards, and a deploy gate that asks the monitoring system what it can see.</div>
</div>

</body>
</html>`;

fs.mkdirSync(path.join(ROOT, "report"), { recursive: true });
const htmlPath = path.join(ROOT, "report/lab8-report.html");
fs.writeFileSync(htmlPath, html);

const unused = steps.filter((s) => !used.includes(s.id)).map((s) => s.id);
if (unused.length) console.log(`note: screenshots not used in the report: ${unused.join(", ")}`);

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto("file://" + htmlPath, { waitUntil: "load" });
const pdfPath = path.join(OUT, "lab8-report.pdf");
await page.pdf({
  path: pdfPath,
  format: "A4",
  landscape: true,
  printBackground: true,
  displayHeaderFooter: true,
  headerTemplate: `<div style="width:100%;padding:0 13mm;font:7.6pt Menlo,monospace;color:#94a3b8;display:flex;justify-content:space-between">
    <span>Lab 8 - Prometheus, Alertmanager and Grafana for a CI-built application</span>
    <span>buildbeacon on kind</span></div>`,
  footerTemplate: `<div style="width:100%;padding:0 13mm;font:7.6pt Menlo,monospace;color:#94a3b8;display:flex;justify-content:space-between">
    <span>Prometheus 3.16.0 - Alertmanager 0.35.1 - Grafana 13.3.2 - Kubernetes 1.37</span>
    <span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
  margin: { top: "13mm", bottom: "14mm", left: "13mm", right: "13mm" },
});
await browser.close();

const size = fs.statSync(pdfPath).size;
console.log(`wrote ${path.relative(ROOT, pdfPath)} (${(size / 1024 / 1024).toFixed(1)} MB), ${figN} figures`);
