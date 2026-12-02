import { resolveBuildInfo, type BuildInfo } from "./info.ts";
import { createMetrics, type MetricsRegistry } from "./metrics.ts";
import { renderPage } from "./ui.ts";

export type App = {
  info: BuildInfo;
  handler: (req: Request) => Promise<Response>;
};

/** Routes are a fixed set so the `route` metric label cannot grow without bound. */
const ROUTES = new Set(["/", "/healthz", "/readyz", "/api/info", "/metrics"]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });

/**
 * Pure request handler factory. Keeping it free of Bun.serve and of module-level
 * state is what makes the endpoint tests trivial: build an app, pass a Request.
 */
export function createApp(info: BuildInfo, startedAt = Date.now(), metrics: MetricsRegistry = createMetrics()): App {
  const respond = async (req: Request, url: URL, uptime: number): Promise<Response> => {
    switch (url.pathname) {
      case "/":
        return new Response(renderPage(info, uptime), {
          headers: { "content-type": "text/html; charset=utf-8" },
        });

      case "/healthz":
        return json({ status: "ok" });

      case "/readyz":
        return json({ status: "ready", uptimeSeconds: Math.round(uptime) });

      case "/api/info":
        return json({ ...info, startedAt: new Date(startedAt).toISOString(), uptimeSeconds: Math.round(uptime) });

      case "/metrics":
        return new Response(metrics.render(info, uptime), {
          headers: { "content-type": "text/plain; version=0.0.4; charset=utf-8" },
        });

      default:
        return json({ error: "not found", path: url.pathname }, 404);
    }
  };

  const handler = async (req: Request): Promise<Response> => {
    const url = new URL(req.url);
    const route = ROUTES.has(url.pathname) ? url.pathname : "other";
    const started = performance.now();
    let status = 500;

    metrics.begin();
    try {
      const res = await respond(req, url, (Date.now() - startedAt) / 1000);
      status = res.status;
      return res;
    } finally {
      metrics.end();
      metrics.observe(req.method, route, status, (performance.now() - started) / 1000);
    }
  };

  return { info, handler };
}

if (import.meta.main) {
  const info = resolveBuildInfo(process.env);
  const app = createApp(info);
  const port = Number(process.env.PORT ?? 8080);

  Bun.serve({ port, fetch: app.handler });
  console.log(JSON.stringify({ msg: "listening", port, build: info.buildNumber, sha: info.shortSha }));
}
