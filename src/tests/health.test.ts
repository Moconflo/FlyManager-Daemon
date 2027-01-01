/**
 * P1-B：可运维性测试。
 *
 * ① 错误率指标（src/platform/log4js-max-log.ts）：log.error 自动计入最近 5 分钟滚动窗口，
 *    时间可注入，断言确定性窗口裁剪；
 * ② GET /healthz（src/platform/daemon-bootstrap.ts）：用真实 daemon 进程（DaemonHarness）访问
 *    随机端口的 /healthz，断言 200 + JSON 字段类型 + 非 GET 405，并确认不泄露 key。
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as http from "node:http";
import * as path from "node:path";

import { DaemonHarness, resolveFullStartPlan } from "./helpers/lifecycle.js";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();

interface ErrorMetrics {
  windowSec: number;
  count: number;
  total: number;
}

/** /healthz 返回体（错误率指标结构）。 */
interface HealthPayload {
  ok: unknown;
  uptimeSec: unknown;
  instances: unknown;
  errors: { windowSec: number; count: number; [key: string]: unknown };
  process: {
    rssBytes: number;
    heapUsedBytes: number;
    heapTotalBytes: number;
    externalBytes: number;
    uptimeSec: number;
  };
  http: {
    scope: string;
    total: number;
    errors5xx: number;
    avgMs: number;
    maxMs: number;
    p50Ms: number;
    p95Ms: number;
    slowMs: number;
    slowCount: number;
    byStatus: Record<string, number>;
  };
  errorCodes: { scope: string; total: number; counts: Record<string, number> };
  [key: string]: unknown;
}

interface LoggingModule {
  default: { error(...args: unknown[]): void; info(...args: unknown[]): void };
  recordErrorMetric(atMs?: number): void;
  getErrorMetrics(atMs?: number): ErrorMetrics;
  resetErrorMetrics(): void;
  ERROR_WINDOW_SEC: number;
}

describe("P1-B：错误率指标（platform/log4js-max-log）", () => {
  const log = req("platform/log4js-max-log") as LoggingModule;

  it("log.error 自动累计窗口计数与进程累计总数", () => {
    log.resetErrorMetrics();
    expect(log.getErrorMetrics()).toEqual({ windowSec: 300, count: 0, total: 0 });

    log.default.error("healthz-metric-test");
    expect(log.getErrorMetrics().count).toBe(1);

    log.default.error("healthz-metric-test-2");
    const metrics = log.getErrorMetrics();
    expect(metrics.windowSec).toBe(log.ERROR_WINDOW_SEC);
    expect(metrics.count).toBe(2);
    expect(metrics.total).toBe(2);

    log.resetErrorMetrics();
    expect(log.getErrorMetrics().count).toBe(0);
  });

  it("5 分钟滚动窗口：仅保留窗口内错误（注入时间，确定性）", () => {
    log.resetErrorMetrics();
    const base = 1_000;
    log.recordErrorMetric(base);
    log.recordErrorMetric(base + 300_000 - 1);

    // now = base + 300000 时 cutoff = base：恰好落在 cutoff 上的时间戳被裁剪，窗口内剩 1 条。
    expect(log.getErrorMetrics(base + 300_000)).toEqual({ windowSec: 300, count: 1, total: 2 });
    // 再过一个窗口，窗口内计数归零，但累计数保留。
    expect(log.getErrorMetrics(base + 600_000)).toEqual({ windowSec: 300, count: 0, total: 2 });

    log.resetErrorMetrics();
  });
});

const fullStart = resolveFullStartPlan();

interface HealthResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: string;
}

describe("P1-B：GET /healthz（真实 daemon 进程）", () => {
  let harness: DaemonHarness | undefined;

  beforeAll(async () => {
    harness = await DaemonHarness.start({
      key: "it-health-key-7c1d3a9e",
      adminKey: "it-health-admin-2f8b6d4a",
      seeds: [],
      fullStart,
    });
  }, 90_000);

  afterAll(async () => {
    await harness?.dispose();
    harness = undefined;
  }, 30_000);

  function current(): DaemonHarness {
    if (!harness) throw new Error("harness 尚未初始化");
    return harness;
  }

  function request(method: string, requestPath: string, headers: Record<string, string> = {}): Promise<HealthResponse> {
    const port = current().port;
    return new Promise((resolve, reject) => {
      const client = http.request(
        { host: "127.0.0.1", port, path: requestPath, method, timeout: 5_000, headers },
        (res) => {
          const chunks: string[] = [];
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => chunks.push(chunk));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: chunks.join("") }));
        }
      );
      client.on("timeout", () => client.destroy(new Error("healthz 请求超时")));
      client.on("error", reject);
      client.end();
    });
  }

  it("返回 200 JSON：ok/uptimeSec/instances/errors 类型正确且不含敏感信息", async () => {
    const res = await request("GET", "/healthz");
    expect(res.status).toBe(200);
    expect(String(res.headers["content-type"] ?? "")).toContain("application/json");

    const payload = JSON.parse(res.body) as HealthPayload;
    expect(payload.ok).toBe(true);
    expect(Number.isInteger(payload.uptimeSec as number)).toBe(true);
    expect(payload.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(payload.instances).toEqual({ total: 0, running: 0 });
    expect(payload.errors.windowSec).toBe(300);
    expect(Number.isInteger(payload.errors.count)).toBe(true);
    expect(payload.errors.count).toBeGreaterThanOrEqual(0);
    expect(payload.process.rssBytes).toBeGreaterThan(0);
    expect(payload.process.heapUsedBytes).toBeGreaterThan(0);
    expect(payload.process.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(payload.http.scope).toBe("process-start");
    expect(payload.http.total).toBeGreaterThanOrEqual(1);
    expect(payload.http.errors5xx).toBe(0);
    expect(payload.http.avgMs).toBeGreaterThanOrEqual(0);
    expect(payload.http.maxMs).toBeGreaterThanOrEqual(0);
    expect(payload.http.p50Ms).toBeGreaterThanOrEqual(0);
    expect(payload.http.p95Ms).toBeGreaterThanOrEqual(payload.http.p50Ms);
    expect(payload.http.slowMs).toBe(1000);
    expect(payload.http.byStatus["200"]).toBeGreaterThanOrEqual(1);
    expect(payload.errorCodes.scope).toBe("process-start");
    expect(Number.isInteger(payload.errorCodes.total)).toBe(true);
    expect(typeof payload.errorCodes.counts).toBe("object");
    // 探针不得泄露 daemon key / adminKey
    expect(res.body).not.toContain("it-health-key-7c1d3a9e");
    expect(res.body).not.toContain("it-health-admin-2f8b6d4a");
  });

  it("查询字符串不影响匹配；非 GET 返回 405", async () => {
    expect((await request("GET", "/healthz?probe=1")).status).toBe(200);
    expect((await request("GET", "/healthz/")).status).toBe(200);

    const post = await request("POST", "/healthz");
    expect(post.status).toBe(405);
    expect(String(post.headers.allow ?? "")).toBe("GET");
  });

  it("Prometheus /metrics 输出聚合指标（默认回环访问）", async () => {
    const res = await request("GET", "/metrics");
    expect(res.status).toBe(200);
    expect(String(res.headers["content-type"] ?? "")).toContain("text/plain");
    expect(res.body).toContain("flymanager_http_requests_total");
    expect(res.body).toContain("flymanager_http_request_duration_seconds_bucket");
    expect(res.body).toContain("flymanager_http_request_duration_seconds_count");
    expect(res.body).toContain("flymanager_classified_errors_total");
    expect(res.body).toContain("flymanager_instances_total 0");
    expect(res.body).toContain("flymanager_process_resident_memory_bytes ");
    expect((await request("POST", "/metrics")).status).toBe(405);
  });
});

describe("P1-B：/healthz 与 /metrics 的 token 访问控制（真实 daemon 进程）", () => {
  let harness: DaemonHarness | undefined;
  const token = "it-health-token-9a3f0b2c";

  beforeAll(async () => {
    harness = await DaemonHarness.start({
      key: "it-health-auth-key-4c8e2a1b",
      adminKey: "it-health-auth-admin-7d1f3e5a",
      seeds: [],
      fullStart,
      env: { FLYMANAGER_HEALTHZ_TOKEN: token },
    });
  }, 90_000);

  afterAll(async () => {
    await harness?.dispose();
    harness = undefined;
  }, 30_000);

  function request(method: string, requestPath: string, headers: Record<string, string>): Promise<HealthResponse> {
    const active = harness;
    if (!active) throw new Error("harness 尚未初始化");
    return new Promise((resolve, reject) => {
      const client = http.request(
        { host: "127.0.0.1", port: active.port, path: requestPath, method, timeout: 5_000, headers },
        (res) => {
          const chunks: string[] = [];
          res.setEncoding("utf8");
          res.on("data", (chunk: string) => chunks.push(chunk));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: chunks.join("") }));
        }
      );
      client.on("timeout", () => client.destroy(new Error("healthz 请求超时")));
      client.on("error", reject);
      client.end();
    });
  }

  it("配置 token 后未认证 401，Bearer / X-Flymanager-Health-Token 可访问 healthz 与 metrics", async () => {
    expect((await request("GET", "/healthz", {})).status).toBe(401);
    expect((await request("GET", "/metrics", {})).status).toBe(401);
    expect((await request("GET", "/healthz", { authorization: "Bearer wrong-token" })).status).toBe(401);

    const health = await request("GET", "/healthz", { authorization: `Bearer ${token}` });
    expect(health.status).toBe(200);
    expect(health.body).not.toContain(token);
    const metrics = await request("GET", "/metrics", { "x-flymanager-health-token": token });
    expect(metrics.status).toBe(200);
    expect(metrics.body).toContain("flymanager_http_requests_total");
    expect(metrics.body).not.toContain(token);
  });
});
