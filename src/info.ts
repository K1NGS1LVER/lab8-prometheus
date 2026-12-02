// Build metadata resolution. Everything the page shows about "which build is this"
// comes from environment variables injected by the pipeline at deploy time.

export type BuildInfo = {
  /** Service name shown in the UI. */
  name: string;
  /** Deployment environment label: local, staging, production. */
  environment: string;
  /** Full git commit SHA, or "unknown" when the image was built outside CI. */
  sha: string;
  /** First 7 characters of the SHA, or "unknown". */
  shortSha: string;
  /** Monotonic build number from the CI system. 0 means "not from CI". */
  buildNumber: number;
  /** Pipeline that produced the image, e.g. jenkins/lab7-pipeline. */
  builtBy: string;
  /** Absolute URL to the CI build page, empty when unavailable. */
  buildUrl: string;
  /** Git ref that was built, e.g. main. */
  branch: string;
  /** ISO-8601 timestamp of the build, empty when unavailable. */
  builtAt: string;
};

const DEFAULT_SHA = "unknown";

/** Truncate a commit SHA to the 7 character form git users recognise. */
export function shortSha(sha: string): string {
  const trimmed = sha.trim();
  if (trimmed === "" || trimmed === DEFAULT_SHA) return DEFAULT_SHA;
  return trimmed.slice(0, 7);
}

/**
 * Read build metadata from an environment-like object.
 * Missing or blank values get a defined default so the app never renders "undefined".
 */
export function resolveBuildInfo(env: Record<string, string | undefined>): BuildInfo {
  const sha = (env.BUILD_SHA ?? "").trim() || DEFAULT_SHA;
  const rawNumber = Number.parseInt((env.BUILD_NUMBER ?? "").trim(), 10);

  return {
    name: (env.APP_NAME ?? "").trim() || "buildbeacon",
    environment: (env.ENVIRONMENT ?? "").trim() || "local",
    sha,
    shortSha: shortSha(sha),
    buildNumber: Number.isFinite(rawNumber) && rawNumber > 0 ? rawNumber : 0,
    builtBy: (env.BUILT_BY ?? "").trim() || "local build",
    buildUrl: (env.BUILD_URL ?? "").trim(),
    branch: (env.BUILD_BRANCH ?? "").trim() || "unknown",
    builtAt: (env.BUILD_TIME ?? "").trim(),
  };
}

/** True when the process was started by a CI system rather than a developer. */
export function isCiBuild(info: BuildInfo): boolean {
  return info.buildNumber > 0 && info.sha !== DEFAULT_SHA;
}

/** One-line identity used in the UI header and in the smoke test. */
export function buildLabel(info: BuildInfo): string {
  if (!isCiBuild(info)) return `${info.name} · local build`;
  return `${info.name} · build #${info.buildNumber} · ${info.shortSha}`;
}

/** Human readable uptime, e.g. "3m 12s". */
export function formatUptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}
