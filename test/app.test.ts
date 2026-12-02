import { describe, expect, it } from "bun:test";
import { buildLabel, formatUptime, isCiBuild, resolveBuildInfo, shortSha } from "../src/info.ts";
import { createApp } from "../src/server.ts";

const ciEnv = {
  APP_NAME: "buildbeacon",
  ENVIRONMENT: "staging",
  BUILD_SHA: "9fceb02d0ae598e95dc970b74767f19372d61af8",
  BUILD_NUMBER: "42",
  BUILT_BY: "jenkins/lab7-pipeline",
  BUILD_URL: "http://localhost:30080/job/lab7-pipeline/42/",
  BUILD_BRANCH: "main",
  BUILD_TIME: "2026-11-30T16:20:00Z",
};

describe("resolveBuildInfo", () => {
  it("falls back to local defaults when nothing is injected", () => {
    const info = resolveBuildInfo({});
    expect(info.sha).toBe("unknown");
    expect(info.shortSha).toBe("unknown");
    expect(info.buildNumber).toBe(0);
    expect(info.builtBy).toBe("local build");
    expect(info.environment).toBe("local");
    expect(isCiBuild(info)).toBe(false);
  });

  it("reads build metadata from the environment", () => {
    const info = resolveBuildInfo(ciEnv);
    expect(info.sha).toHaveLength(40);
    expect(info.shortSha).toBe("9fceb02");
    expect(info.buildNumber).toBe(42);
    expect(info.branch).toBe("main");
    expect(isCiBuild(info)).toBe(true);
    expect(buildLabel(info)).toBe("buildbeacon · build #42 · 9fceb02");
  });

  it("treats whitespace-only values as missing", () => {
    const info = resolveBuildInfo({ BUILD_SHA: "   ", BUILD_NUMBER: "  ", ENVIRONMENT: "" });
    expect(info.sha).toBe("unknown");
    expect(info.buildNumber).toBe(0);
    expect(info.environment).toBe("local");
  });

  it("rejects a non-numeric build number instead of rendering NaN", () => {
    expect(resolveBuildInfo({ BUILD_NUMBER: "not-a-number" }).buildNumber).toBe(0);
  });
});

describe("helpers", () => {
  it("shortens a SHA to seven characters", () => {
    expect(shortSha("9fceb02d0ae598e95dc970b74767f19372d61af8")).toBe("9fceb02");
    expect(shortSha("abc")).toBe("abc");
  });

  it("formats uptime at each magnitude", () => {
    expect(formatUptime(9)).toBe("9s");
    expect(formatUptime(192)).toBe("3m 12s");
    expect(formatUptime(7325)).toBe("2h 2m");
    expect(formatUptime(-5)).toBe("0s");
  });
});

describe("HTTP handler", () => {
  const app = createApp(resolveBuildInfo(ciEnv));

  it("answers the health probe", async () => {
    const res = await app.handler(new Request("http://localhost/healthz"));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("reports the injected build identity", async () => {
    const res = await app.handler(new Request("http://localhost/api/info"));
    const body = (await res.json()) as Record<string, unknown>;
    expect(body.buildNumber).toBe(42);
    expect(body.shortSha).toBe("9fceb02");
    expect(body.environment).toBe("staging");
  });

  it("renders the dashboard with the build label", async () => {
    const res = await app.handler(new Request("http://localhost/"));
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("build #42");
  });

  it("exposes Prometheus metrics", async () => {
    const res = await app.handler(new Request("http://localhost/metrics"));
    expect(await res.text()).toContain("buildbeacon_build_number 42");
  });

  it("returns 404 for an unknown route", async () => {
    const res = await app.handler(new Request("http://localhost/nope"));
    expect(res.status).toBe(404);
  });
});

describe("request metrics", () => {
  it("counts requests by method, route and status, including 404s", async () => {
    const app = createApp(resolveBuildInfo(ciEnv));
    await app.handler(new Request("http://localhost/healthz"));
    await app.handler(new Request("http://localhost/nope"));
    await app.handler(new Request("http://localhost/nope"));

    const body = await (await app.handler(new Request("http://localhost/metrics"))).text();
    expect(body).toContain('buildbeacon_requests_total{method="GET",route="/healthz",status="200"} 1');
    expect(body).toContain('buildbeacon_requests_total{method="GET",route="other",status="404"} 2');
  });

  it("records latency in cumulative histogram buckets", async () => {
    const app = createApp(resolveBuildInfo(ciEnv));
    await app.handler(new Request("http://localhost/healthz"));
    const body = await (await app.handler(new Request("http://localhost/metrics"))).text();

    expect(body).toContain('buildbeacon_request_duration_seconds_bucket{method="GET",route="/healthz",le="0.005"}');
    expect(body).toContain('buildbeacon_request_duration_seconds_bucket{method="GET",route="/healthz",le="+Inf"} 1');
    expect(body).toContain('buildbeacon_request_duration_seconds_count{method="GET",route="/healthz"} 1');
  });

  it("exposes build identity as a labelled gauge for dashboards", async () => {
    const app = createApp(resolveBuildInfo(ciEnv));
    const body = await (await app.handler(new Request("http://localhost/metrics"))).text();
    expect(body).toContain(
      'buildbeacon_build_info{build="42",sha="9fceb02",environment="staging",built_by="jenkins/lab7-pipeline"} 1',
    );
  });
});
