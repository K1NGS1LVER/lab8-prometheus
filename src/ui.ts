import { buildLabel, formatUptime, type BuildInfo } from "./info.ts";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderPage(info: BuildInfo, uptimeSeconds: number): string {
  const ci = info.buildNumber > 0;
  const buildLink = info.buildUrl
    ? `<a href="${esc(info.buildUrl)}" target="_blank" rel="noreferrer">${esc(info.buildUrl)}</a>`
    : `<span class="muted">not set</span>`;

  const rows: Array<[string, string]> = [
    ["commit", info.sha === "unknown" ? `<span class="muted">unknown</span>` : `<code>${esc(info.shortSha)}</code>`],
    ["branch", `<code>${esc(info.branch)}</code>`],
    ["build", ci ? `<code>#${info.buildNumber}</code>` : `<span class="muted">not a CI build</span>`],
    ["built by", esc(info.builtBy)],
    ["built at", info.builtAt ? `<code>${esc(info.builtAt)}</code>` : `<span class="muted">unknown</span>`],
    ["environment", `<span class="pill">${esc(info.environment)}</span>`],
    ["pipeline", buildLink],
    ["uptime", `<code>${esc(formatUptime(uptimeSeconds))}</code>`],
  ];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${esc(buildLabel(info))}</title>
<style>
  :root {
    color-scheme: dark;
    --bg: #0b0f17;
    --card: #111823;
    --line: #1f2b3a;
    --ink: #e6edf6;
    --muted: #7d8ea3;
    --accent: #58e1c1;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 32px;
    background: radial-gradient(900px 480px at 12% -10%, #17304a 0%, var(--bg) 58%, #06080d 100%);
    color: var(--ink);
    font: 15px/1.6 "Helvetica Neue", -apple-system, "Segoe UI", Inter, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .card {
    width: min(760px, 100%); background: var(--card); border: 1px solid var(--line);
    border-radius: 16px; padding: 30px 32px 26px;
    box-shadow: 0 30px 70px rgba(0, 0, 0, .5), inset 0 1px 0 rgba(255, 255, 255, .04);
  }
  .eyebrow {
    font: 11px/1 ui-monospace, Menlo, monospace; letter-spacing: .18em; text-transform: uppercase;
    color: var(--accent); margin-bottom: 14px;
  }
  h1 { font-size: 27px; line-height: 1.2; letter-spacing: -.02em; margin: 0 0 6px; font-weight: 650; }
  .sub { color: var(--muted); margin: 0 0 24px; font: 13px/1.5 ui-monospace, Menlo, monospace; }
  table { width: 100%; border-collapse: collapse; }
  th, td { text-align: left; padding: 10px 0; border-top: 1px solid var(--line); vertical-align: top; }
  th { width: 130px; font: 11px/1.6 ui-monospace, Menlo, monospace; letter-spacing: .1em;
       text-transform: uppercase; color: var(--muted); font-weight: 500; }
  td { font-size: 13.5px; overflow-wrap: anywhere; }
  code { font: 12.5px ui-monospace, Menlo, monospace; background: #0a1019; border: 1px solid var(--line);
         border-radius: 5px; padding: 1px 6px; }
  a { color: var(--accent); text-decoration: none; border-bottom: 1px solid rgba(88, 225, 193, .35); }
  .muted { color: var(--muted); }
  .pill { font: 11px ui-monospace, Menlo, monospace; letter-spacing: .06em; text-transform: uppercase;
          background: rgba(88, 225, 193, .12); color: var(--accent);
          border: 1px solid rgba(88, 225, 193, .3); border-radius: 999px; padding: 2px 10px; }
  footer { margin-top: 22px; padding-top: 16px; border-top: 1px solid var(--line);
           color: var(--muted); font: 11.5px ui-monospace, Menlo, monospace; }
</style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">deployed artifact</div>
    <h1>${esc(buildLabel(info))}</h1>
    <p class="sub">GET /api/info · GET /healthz · GET /metrics</p>
    <table>
      ${rows.map(([k, v]) => `<tr><th>${k}</th><td>${v}</td></tr>`).join("\n      ")}
    </table>
    <footer>this page is rendered by the container that is currently serving your request</footer>
  </main>
</body>
</html>`;
}
