// Drives lab8 end to end and captures one xterm.js screenshot per terminal step plus real
// browser screenshots of Jenkins, Prometheus, Grafana and Alertmanager.
// Usage: bun automation/capture.mjs
import { spawn } from "node:child_process";
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const SHOTS = path.join(ROOT, "screenshots");
const CICD = "cicd";
const APP = "lab8";
const MONITORING = "monitoring";
const JOB = "lab8-pipeline";
const JENKINS = "http://localhost:30080";
const APP_URL = "http://localhost:30081";
const PROM = "http://localhost:30090";
const GRAFANA = "http://localhost:30092";
const ALERTMANAGER = "http://localhost:30093";
const REPO = "K1NGS1LVER/lab8-prometheus";
const KEEP_CLUSTER = process.env.KEEP_CLUSTER === "1";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function strip(s) {
  return s
    .replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "")
    .replace(/\x1b\][^\x07]*\x07/g, "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "");
}

function sh(cmd, { timeout = 1800000, cwd = ROOT } = {}) {
  return new Promise((resolve) => {
    const started = Date.now();
    const p = spawn("zsh", ["-lc", cmd], {
      cwd,
      env: { ...process.env, PATH: `/opt/homebrew/bin:${process.env.PATH}`, TERM: "xterm-256color", NO_COLOR: "1" },
    });
    let out = "";
    p.stdout.on("data", (d) => (out += d.toString()));
    p.stderr.on("data", (d) => (out += d.toString()));
    const timer = setTimeout(() => p.kill("SIGKILL"), timeout);
    p.on("close", (code) => {
      clearTimeout(timer);
      resolve({ out, code, ms: Date.now() - started });
    });
  });
}

// The Jenkins UI is behind authentication; a crumb + session cookie is the only way the
// REST trigger works without a plugin.
const BUILD = `PRE=$(curl -s -u admin:admin '${JENKINS}/job/${JOB}/api/json?tree=lastBuild%5Bnumber%5D' | jq -r '.lastBuild.number // 0')
echo "$PRE" > /tmp/lab8-pre
CJ=$(mktemp)
CRUMB=$(curl -s -c "$CJ" -u admin:admin ${JENKINS}/crumbIssuer/api/json | jq -r .crumb)
curl -s -b "$CJ" -c "$CJ" -u admin:admin -H "Jenkins-Crumb: $CRUMB" \\
  -X POST '${JENKINS}/job/${JOB}/build'`;

/** Wait for a build newer than PRE to stop, then print a one-line verdict. */
const WAIT = `PRE=$(cat /tmp/lab8-pre 2>/dev/null || echo 0)
for i in $(seq 1 900); do
  sleep 2
  STATE=$(curl -s -u admin:admin '${JENKINS}/job/${JOB}/api/json?tree=lastBuild%5Bnumber%2Cbuilding%2Cresult%5D' | jq -r '.lastBuild | "\\(.number) \\(.building) \\(.result)"')
  echo "$STATE" | grep -q '^[0-9]' || continue
  set -- \${=STATE}
  [ "$1" -gt "$PRE" ] && [ "$2" = "false" ] && [ "$3" != "null" ] && break
done
echo "build #$1 finished: $3"
[ "$3" = "SUCCESS" ] || { echo "expected SUCCESS, got $3" >&2; exit 1; }`;

const WAIT_FIRING = `for i in $(seq 1 300); do
  N=$(curl -s -G '${PROM}/api/v1/query' --data-urlencode 'query=count(ALERTS{alertstate="firing",alertname="BuildbeaconDown"})' | jq -r '.data.result[0].value[1] // 0')
  [ -n "$N" ] && [ "$N" != "0" ] && break
  sleep 2
done
echo "firing alerts: $N"
curl -s -G '${PROM}/api/v1/query' --data-urlencode 'query=ALERTS{alertstate="firing"}' \\
  | jq -r '.data.result[] | "  \\(.metric.alertname)  severity=\\(.metric.severity)  since=\\(.value[1])"'`;

const WAIT_RESOLVED = `for i in $(seq 1 150); do
  N=$(curl -s -G '${PROM}/api/v1/query' --data-urlencode 'query=count(ALERTS{alertstate="firing"})' | jq -r '.data.result[0].value[1] // 0')
  [ -z "$N" ] || [ "$N" = "0" ] && break
  sleep 2
done
echo "firing alerts: \${N:-0}"
kubectl -n ${APP} get pods -o wide`;

fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch();
const termPage = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
await termPage.goto("file://" + path.join(ROOT, "automation/terminal.html"));
await termPage.addStyleTag({ path: path.join(ROOT, "node_modules/@xterm/xterm/css/xterm.css") });
await termPage.addScriptTag({ path: path.join(ROOT, "node_modules/@xterm/xterm/lib/xterm.js") });
await termPage.addScriptTag({ path: path.join(ROOT, "node_modules/@xterm/addon-fit/lib/addon-fit.js") });
await termPage.evaluate(() => {
  const term = new Terminal({
    fontFamily: 'Menlo, "SF Mono", SFMono-Regular, monospace',
    fontSize: 14.5,
    lineHeight: 1.28,
    cursorBlink: false,
    convertEol: true,
    scrollback: 4000,
    theme: {
      background: "#0d1117",
      foreground: "#d6deeb",
      cursor: "#0d1117",
      selectionBackground: "#264f78",
      black: "#0d1117",
      red: "#ff7b72",
      green: "#7ee787",
      yellow: "#e3b341",
      blue: "#79c0ff",
      magenta: "#d2a8ff",
      cyan: "#56d4dd",
      white: "#c9d1d9",
      brightBlack: "#6e7681",
      brightRed: "#ffa198",
      brightGreen: "#56d364",
      brightYellow: "#e3b341",
      brightBlue: "#a5d6ff",
      brightMagenta: "#d2a8ff",
      brightCyan: "#76e3ea",
      brightWhite: "#f0f6fc",
    },
  });
  const fit = new FitAddon.FitAddon();
  term.loadAddon(fit);
  term.open(document.getElementById("term"));
  fit.fit();
  window.__term = term;
});

const steps = [];
let index = 0;

async function render(title, body, badge) {
  return await termPage.evaluate(
    ({ title, body, badge }) => {
      document.getElementById("title").textContent = title;
      document.getElementById("badge").textContent = badge;
      const term = window.__term;
      term.reset();
      term.write(body);
      return new Promise((resolve) =>
        setTimeout(() => {
          const active = term.buffer.active;
          const rows = active.baseY > 0 ? term.rows : active.cursorY + 1;
          resolve({ rows, rows_total: term.rows });
        }, 120),
      );
    },
    { title, body, badge },
  );
}

async function record(id, { title, cmd, out, code = 0, ms = 0, note = "", badge = "zsh" }) {
  index++;
  const name = `${String(index).padStart(2, "0")}-${id}.png`;
  const body =
    (note ? `\x1b[2m# ${note}\x1b[0m\n` : "") +
    `\x1b[1;36m❯ ${cmd.replace(/\n/g, "\n  ")}\x1b[0m\n` +
    (strip(out).trimEnd() ? strip(out).trimEnd() + "\n" : "") +
    `\x1b[2m[exit ${code} · ${(ms / 1000).toFixed(1)}s]\x1b[0m`;
  const { rows, rows_total } = await render(title, body, badge);
  const height = Math.min(900, Math.max(340, 22 + 38 + 12 + Math.ceil((rows + 1) * 18.56) + 12));
  await sleep(250);
  await termPage.screenshot({ path: path.join(SHOTS, name), clip: { x: 0, y: 0, width: 1440, height } });
  steps.push({ id, title, cmd, exitCode: code, ms, screenshot: name, rows, rowsTotal: rows_total });
  console.log(`✓ ${name} (exit ${code}, ${(ms / 1000).toFixed(1)}s, ${rows}/${rows_total} rows)`);
  return { out, code };
}

async function shot(id, options) {
  const { title, cmd } = options;
  const { out, code, ms } = await sh(cmd);
  return await record(id, { ...options, out, code, ms });
}

async function browserShot(id, { title, url, waitFor, height = 900, fullPage = false, auth, login = false }) {
  index++;
  const name = `${String(index).padStart(2, "0")}-${id}.png`;
  const context = await browser.newContext({
    viewport: { width: 1600, height },
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  // Jenkins authenticates with a form, not HTTP basic auth: httpCredentials would only
  // render the sign-in page. Log in once, then the session cookie covers the target URL.
  if (login && auth) {
    await page.goto(`${JENKINS}/login`, { waitUntil: "domcontentloaded", timeout: 60000 });
    await page.fill('input[name="j_username"]', auth.username);
    await page.fill('input[name="j_password"]', auth.password);
    await Promise.all([
      page.waitForNavigation({ waitUntil: "domcontentloaded", timeout: 60000 }),
      page.click('button[type="submit"], input[type="submit"]'),
    ]);
    if (await page.locator('input[name="j_username"]').count()) {
      throw new Error("Jenkins login failed: still on the sign-in form");
    }
  }
  await page.goto(url, { waitUntil: "domcontentloaded", timeout: 60000 });
  if (waitFor) await page.waitForSelector(waitFor, { timeout: 90000 }).catch(() => {});
  await page.waitForLoadState("networkidle").catch(() => {});
  await sleep(3500);
  await page.screenshot({ path: path.join(SHOTS, name), fullPage });
  await context.close();
  steps.push({ id, title, cmd: url, screenshot: name });
  console.log(`✓ ${name} (browser)`);
}

console.log("• resetting");
await sh(
  `kind delete cluster --name lab8 >/dev/null 2>&1
docker rm -f kind-registry >/dev/null 2>&1
true`,
);

console.log("• capturing");

await shot("environment", {
  title: "lab8 — toolchain",
  cmd: `echo "macOS    $(sw_vers -productVersion)"
echo "bun      $(bun --version)"
echo "docker   $(docker --version | cut -d, -f1)"
echo "kind     $(kind version)"
echo "kubectl  $(kubectl version --client -o json | jq -r .clientVersion.gitVersion)"
echo "helm     $(helm version --short)"
echo "gh       $(gh --version | head -1)"`,
});

await shot("project-layout", {
  title: "lab8 — project layout",
  cmd: `find . -path ./node_modules -prune -o -path ./.git -prune -o -path ./screenshots -prune -o -path ./output -prune -o -path ./report -prune -o -type f -print | sed 's|^\\./||' | sort`,
});

await shot("publish", {
  title: "lab8 — the pipeline builds what is on GitHub",
  note: "Jenkins clones anonymously, so the source has to be pushed before a build means anything",
  cmd: `git add -A
git -c commit.gpgsign=false commit -qm "lab8: capture run" 2>/dev/null || echo "# nothing to commit"
git push
echo
gh repo view --json name,visibility,url -q '"repo     \\(.name)\\nvisible  \\(.visibility)\\nurl      \\(.url)"'
git log --oneline -1`,
});

await shot("registry", {
  title: "lab8 — in-cluster registry, on the kind network",
  note: "one registry container, shared by the node and by the pipeline pods",
  cmd: `docker run -d --restart=always -p 127.0.0.1:5001:5000 --name kind-registry registry:2 >/dev/null
docker network connect kind kind-registry
docker ps --filter name=kind-registry --format '{{.Names}}  {{.Image}}  {{.Status}}'
echo
echo "# who can reach it:"
docker network inspect kind --format '{{range .Containers}}{{.Name}} {{end}}'`,
});

await shot("cluster-create", {
  title: "lab8 — the kind cluster, five NodePorts",
  note: "Jenkins 30080, app 30081, Prometheus 30090, Grafana 30092, Alertmanager 30093",
  cmd: `kind create cluster --config kind/cluster.yaml 2>&1 | tail -6
kubectl wait --for=condition=Ready node/lab8-control-plane --timeout=120s
kubectl get nodes -o wide`,
});

await shot("platform-images", {
  title: "lab8 — the two platform images",
  note: "the same agent and controller images as lab7; only their tag changes",
  cmd: `docker build -t lab8/agent:1.0.0 agent/ 2>&1 | tail -3
docker build -t lab8/jenkins:1.0.0 jenkins/ 2>&1 | tail -3
echo
docker images --filter reference='lab8/*' --format '{{.Repository}}:{{.Tag}}  {{.Size}}'`,
});

await shot("kind-load", {
  title: "lab8 — load the platform images into the node",
  cmd: `kind load docker-image --name lab8 lab8/agent:1.0.0 lab8/jenkins:1.0.0
docker exec lab8-control-plane crictl images | grep lab8`,
});

await shot("namespaces", {
  title: "lab8 — three namespaces, three jobs",
  cmd: `set -eu
kubectl apply -f k8s/01-namespaces.yaml
kubectl get ns cicd lab8 monitoring --show-labels
echo
echo "# the agent can read monitoring but not create anything there:"
printf '  %-38s %s\\n' 'get services -n monitoring' "$(kubectl auth can-i get services -n monitoring --as=system:serviceaccount:${CICD}:jenkins-agent 2>&1)"
printf '  %-38s %s\\n' 'create pods -n monitoring' "$(kubectl auth can-i create pods -n monitoring --as=system:serviceaccount:${CICD}:jenkins-agent 2>&1)"
printf '  %-38s %s\\n' 'create pods/portforward -n monitoring' "$(kubectl auth can-i create pods/portforward -n monitoring --as=system:serviceaccount:${CICD}:jenkins-agent 2>&1)"
printf '  %-38s %s\\n' 'get secrets -n cicd' "$(kubectl auth can-i get secrets -n cicd --as=system:serviceaccount:${CICD}:jenkins-agent 2>&1)"`,
});

await shot("monitoring-stack", {
  title: "lab8 — the monitoring stack",
  note: "Prometheus, Alertmanager, Grafana, kube-state-metrics and node-exporter, all as manifests",
  cmd: `set -eu
kubectl apply -k k8s/monitoring 2>&1 | tail -18
for d in prometheus alertmanager grafana kube-state-metrics; do
  kubectl -n ${MONITORING} rollout status deploy/$d --timeout=300s
done
kubectl -n ${MONITORING} rollout status ds/node-exporter --timeout=300s
kubectl -n ${MONITORING} get pods -o wide
echo
kubectl -n ${MONITORING} get svc`,
});

await shot("monitoring-targets", {
  title: "lab8 — Prometheus is discovering the cluster",
  note: "buildbeacon has no targets yet; the app has not been deployed",
  cmd: `for i in $(seq 1 60); do curl -fsS ${PROM}/-/ready >/dev/null 2>&1 && break; sleep 2; done
curl -s '${PROM}/api/v1/targets?state=active' \\
  | jq -r '.data.activeTargets[] | "  \\(.labels.job)\\t\\(.scrapeUrl)\\t\\(.health)"' | sort -u
echo
curl -s '${PROM}/api/v1/rules' | jq -r '.data.groups[] | "  group \\(.name): \\(.rules | length) rules"'`,
});

await shot("jenkins-deploy", {
  title: "lab8 — the controller comes up",
  cmd: `set -eu
kubectl apply -f k8s/02-jenkins-rbac.yaml -f k8s/03-agent-rbac.yaml -f k8s/04-jenkins.yaml
kubectl -n ${CICD} rollout status deploy/jenkins --timeout=300s
kubectl -n ${CICD} get deploy,svc,pvc
echo
kubectl -n ${CICD} get pods -o wide`,
});

await shot("jenkins-ready", {
  title: "lab8 — configuration as code, no setup wizard",
  cmd: `for i in $(seq 1 60); do curl -fsS ${JENKINS}/login >/dev/null 2>&1 && break; sleep 2; done
kubectl -n ${CICD} logs deploy/jenkins | grep -iE 'Configuration as Code|import|Started' | tail -3
echo
echo "# the job exists because casc.yaml declared it:"
curl -s -u admin:admin '${JENKINS}/api/json?tree=jobs%5Bname%5D' | jq -r '.jobs[].name'
echo "# anonymous access is denied:"
curl -s -o /dev/null -w 'GET /api/json -> HTTP %{http_code}\\n' ${JENKINS}/api/json`,
});

await browserShot("jenkins-ui", {
  title: "lab8 — Jenkins, configured by the pipeline itself",
  url: `${JENKINS}/job/${JOB}/`,
  auth: { username: "admin", password: "admin" },
  login: true,
  height: 820,
});

await shot("build-trigger", {
  title: "lab8 — trigger a build, watch the pod appear",
  note: "a crumb and a session cookie, because CSRF protection is on",
  cmd: `${BUILD}
for i in $(seq 1 60); do
  POD=$(kubectl -n ${CICD} get pods -l jenkins=slave -o name 2>/dev/null | head -1)
  [ -n "$POD" ] && break
  sleep 1
done
kubectl -n ${CICD} get pods -o wide
echo
kubectl -n ${CICD} get $POD \\
  -o custom-columns='CONTAINER:.spec.containers[*].name,IMAGE:.spec.containers[*].image' --no-headers | tr -s ' ' '\\n' | head -8`,
});

await shot("build-green", {
  title: "lab8 — a green build, including the Observe stage",
  cmd: `${WAIT}
echo
curl -s -u admin:admin '${JENKINS}/job/${JOB}/lastBuild/consoleText' \\
  | grep -E 'Checkout|Install|Typecheck|Unit tests|Build image|Deploy|Smoke test|Observe|SMOKE|MONITORING|deploying|pushed |Finished' | tail -18`,
});

await browserShot("jenkins-build-ui", {
  title: "lab8 — the build page, every stage green",
  url: `${JENKINS}/job/${JOB}/lastBuild/`,
  auth: { username: "admin", password: "admin" },
  login: true,
  height: 900,
  fullPage: true,
});

await shot("app-metrics", {
  title: "lab8 — the app exposes what the dashboards need",
  cmd: `set -eu
curl -s ${APP_URL}/api/info | jq
echo
curl -s ${APP_URL}/metrics | grep -E '^buildbeacon_(up|build_number|build_info|requests_total|request_duration_seconds_bucket)' | head -12
echo
curl -s -o /dev/null -w 'healthz -> HTTP %{http_code}\\n' ${APP_URL}/healthz`,
});

// Give Prometheus and Grafana a stream of requests to chart.
await sh(`nohup ./scripts/load.sh ${APP_URL} 900 >/tmp/lab8-load.log 2>&1 & echo "load generator started: $!"`);
await sleep(35000);

await shot("prometheus-targets", {
  title: "lab8 — Prometheus is scraping both replicas",
  cmd: `curl -s '${PROM}/api/v1/targets?state=active' \\
  | jq -r '.data.activeTargets[] | select(.labels.job=="buildbeacon") | "  \\(.labels.pod)\\t\\(.scrapeUrl)\\t\\(.health)"'
echo
curl -s -G '${PROM}/api/v1/query' --data-urlencode 'query=up{job="buildbeacon"}' \\
  | jq -r '.data.result[] | "  up{job=buildbeacon,pod=\\(.metric.pod)} = \\(.value[1])"'`,
});

await browserShot("prometheus-targets-ui", {
  title: "lab8 — Prometheus, targets page",
  url: `${PROM}/targets`,
  waitFor: "text=buildbeacon",
  height: 1100,
  fullPage: true,
});

await browserShot("prometheus-alerts-ui", {
  title: "lab8 — Prometheus, alert rules loaded",
  url: `${PROM}/alerts`,
  waitFor: "text=BuildbeaconDown",
  height: 1100,
  fullPage: true,
});

await browserShot("grafana-app", {
  title: "lab8 — Grafana, application dashboard",
  url: `${GRAFANA}/d/buildbeacon-app/?orgId=1&kiosk&from=now-30m&to=now&refresh=10s`,
  waitFor: "text=Requests / second",
  height: 1300,
});

await browserShot("grafana-cluster", {
  title: "lab8 — Grafana, cluster and container dashboard",
  url: `${GRAFANA}/d/lab8-cluster/?orgId=1&kiosk&from=now-30m&to=now&refresh=10s`,
  waitFor: "text=Node CPU",
  height: 1250,
});

await shot("break-the-app", {
  title: "lab8 — make the alert condition real",
  note: "scaling to zero removes every scrape target; this is a genuine outage, not a synthetic alert",
  cmd: `set -eu
kubectl -n ${APP} scale deployment/buildbeacon --replicas=0
kubectl -n ${APP} rollout status deploy/buildbeacon --timeout=120s
${WAIT_FIRING}`,
});

await browserShot("prometheus-firing", {
  title: "lab8 — Prometheus, alerts firing",
  url: `${PROM}/alerts`,
  waitFor: "text=BuildbeaconDown",
  height: 1100,
  fullPage: true,
});

await browserShot("alertmanager-firing", {
  title: "lab8 — Alertmanager, the routed alert",
  url: `${ALERTMANAGER}/#/alerts`,
  waitFor: "text=BuildbeaconDown",
  height: 1000,
  fullPage: true,
});

await browserShot("grafana-firing", {
  title: "lab8 — Grafana, the outage in the application view",
  url: `${GRAFANA}/d/buildbeacon-app/?orgId=1&kiosk&from=now-15m&to=now&refresh=10s`,
  waitFor: "text=Firing alerts",
  height: 1300,
});

await shot("restore", {
  title: "lab8 — restore the Deployment, watch the alert resolve",
  cmd: `set -eu
kubectl -n ${APP} scale deployment/buildbeacon --replicas=2
kubectl -n ${APP} rollout status deploy/buildbeacon --timeout=180s
echo
${WAIT_RESOLVED}
echo
echo "# the alert history is still visible in Prometheus:"
curl -s -G '${PROM}/api/v1/query' --data-urlencode 'query=ALERTS{alertname="BuildbeaconDown"}' \\
  | jq -r '.data.result[] | "  \\(.metric.alertstate)"' | sort -u`,
});

if (!KEEP_CLUSTER) {
  await shot("teardown", {
    title: "lab8 — teardown",
    cmd: `kind delete cluster --name lab8
docker rm -f kind-registry
kubectl config get-contexts -o name`,
  });
} else {
  await shot("keep-cluster", {
    title: "lab8 — cluster kept running",
    cmd: `kubectl get ns
echo
kubectl -n ${MONITORING} get pods
echo
echo "Jenkins        ${JENKINS}"
echo "App            ${APP_URL}"
echo "Prometheus     ${PROM}"
echo "Grafana        ${GRAFANA}"
echo "Alertmanager   ${ALERTMANAGER}"`,
  });
}

await browser.close();

fs.mkdirSync(path.join(ROOT, "output"), { recursive: true });
const manifest = { generatedAt: new Date().toISOString(), job: JOB, steps };
fs.writeFileSync(path.join(ROOT, "output/steps.json"), JSON.stringify(manifest, null, 2));
console.log(`\n${steps.length} screenshots written to screenshots/`);
