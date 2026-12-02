// Prometheus instrumentation for buildbeacon.
//
// The registry is created per app instance, not at module scope, so tests can build two
// apps and get independent counters. Only the labels the dashboards actually group by are
// kept: route is normalised to a fixed set, which caps cardinality at one entry per
// method/route/status combination.
import type { BuildInfo } from "./info.ts";

/** Request latency buckets in seconds. Chosen around the 5ms-500ms range a tiny service lives in. */
export const LATENCY_BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5];

type Histogram = {
  method: string;
  route: string;
  /** Non-cumulative bucket counts, same order and length as LATENCY_BUCKETS. */
  counts: number[];
  sum: number;
  count: number;
};

export type MetricsRegistry = {
  begin(): void;
  end(): void;
  observe(method: string, route: string, status: number, seconds: number): void;
  render(info: BuildInfo, uptimeSeconds: number): string;
};

const escapeLabel = (value: string) =>
  value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");

const labels = (pairs: Array<[string, string]>) =>
  `{${pairs.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(",")}}`;

export function createMetrics(buckets: number[] = LATENCY_BUCKETS): MetricsRegistry {
  const requests = new Map<string, number>();
  const histograms = new Map<string, Histogram>();
  let inFlight = 0;

  return {
    begin() {
      inFlight++;
    },

    end() {
      inFlight = Math.max(0, inFlight - 1);
    },

    observe(method, route, status, seconds) {
      const requestKey = `${method}\u0000${route}\u0000${status}`;
      requests.set(requestKey, (requests.get(requestKey) ?? 0) + 1);

      const histogramKey = `${method}\u0000${route}`;
      let histogram = histograms.get(histogramKey);
      if (!histogram) {
        histogram = { method, route, counts: buckets.map(() => 0), sum: 0, count: 0 };
        histograms.set(histogramKey, histogram);
      }
      histogram.sum += Math.max(0, seconds);
      histogram.count++;
      const index = buckets.findIndex((upper) => seconds <= upper);
      histogram.counts[index === -1 ? buckets.length - 1 : index]! += 1;
    },

    render(info, uptimeSeconds) {
      const lines: string[] = [
        "# HELP buildbeacon_up always 1 while the process is serving",
        "# TYPE buildbeacon_up gauge",
        "buildbeacon_up 1",
        "# HELP buildbeacon_build_number CI build that produced this image, 0 when built locally",
        "# TYPE buildbeacon_build_number gauge",
        `buildbeacon_build_number ${info.buildNumber}`,
        "# HELP buildbeacon_build_info build identity as labels, always 1",
        "# TYPE buildbeacon_build_info gauge",
        `buildbeacon_build_info${labels([
          ["build", String(info.buildNumber)],
          ["sha", info.shortSha],
          ["environment", info.environment],
          ["built_by", info.builtBy],
        ])} 1`,
        "# HELP buildbeacon_uptime_seconds seconds since process start",
        "# TYPE buildbeacon_uptime_seconds gauge",
        `buildbeacon_uptime_seconds ${Math.round(uptimeSeconds)}`,
        "# HELP buildbeacon_in_flight_requests requests currently being served",
        "# TYPE buildbeacon_in_flight_requests gauge",
        `buildbeacon_in_flight_requests ${inFlight}`,
        "# HELP buildbeacon_requests_total HTTP requests served",
        "# TYPE buildbeacon_requests_total counter",
      ];

      for (const key of [...requests.keys()].sort()) {
        const [method, route, status] = key.split("\u0000");
        lines.push(
          `buildbeacon_requests_total${labels([
            ["method", method!],
            ["route", route!],
            ["status", status!],
          ])} ${requests.get(key)}`,
        );
      }

      lines.push(
        "# HELP buildbeacon_request_duration_seconds request latency",
        "# TYPE buildbeacon_request_duration_seconds histogram",
      );

      for (const key of [...histograms.keys()].sort()) {
        const histogram = histograms.get(key)!;
        const base: Array<[string, string]> = [
          ["method", histogram.method],
          ["route", histogram.route],
        ];
        let cumulative = 0;
        buckets.forEach((upper, index) => {
          cumulative += histogram.counts[index]!;
          lines.push(
            `buildbeacon_request_duration_seconds_bucket${labels([...base, ["le", String(upper)]])} ${cumulative}`,
          );
        });
        lines.push(
          `buildbeacon_request_duration_seconds_bucket${labels([...base, ["le", "+Inf"]])} ${histogram.count}`,
          `buildbeacon_request_duration_seconds_sum${labels(base)} ${histogram.sum}`,
          `buildbeacon_request_duration_seconds_count${labels(base)} ${histogram.count}`,
        );
      }

      return `${lines.join("\n")}\n`;
    },
  };
}
