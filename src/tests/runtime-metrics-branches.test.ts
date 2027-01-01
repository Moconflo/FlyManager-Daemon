/**
 * 覆盖率补充测试：shared/runtime-metrics 的边界分支。
 *
 * 覆盖非法错误码/映射上限回退 OTHER、非有限耗时清洗、超长耗时落入 +Inf 桶、
 * 分位数兜底以及 Prometheus extras 缺省/部分提供。
 */
import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }, modulesRoot?: string): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface MetricsModule {
  resetRuntimeMetricsForTests(): void;
  recordHttpRequest(status: number, durationMs: number): void;
  recordErrorCode(code: string): void;
  renderPrometheusMetrics(extra?: {
    instancesTotal?: number;
    instancesRunning?: number;
    errorsWindowCount?: number;
  }): string;
  getRuntimeMetrics(): {
    http: {
      total: number;
      errors5xx: number;
      avgMs: number;
      maxMs: number;
      p50Ms: number;
      p95Ms: number;
      slowCount: number;
      byStatus: Record<string, number>;
    };
    errorCodes: { total: number; counts: Record<string, number> };
  };
}

function reset(metrics: MetricsModule): void {
  metrics.resetRuntimeMetricsForTests();
}

describe("runtime-metrics 边界分支", () => {
  it("recordErrorCode 忽略非字符串/空串/超长串并记录合法错误码", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    reset(metrics);
    metrics.recordErrorCode(undefined as unknown as string);
    metrics.recordErrorCode(123 as unknown as string);
    metrics.recordErrorCode("");
    metrics.recordErrorCode("x".repeat(97));
    expect(metrics.getRuntimeMetrics().errorCodes.total).toBe(0);

    metrics.recordErrorCode("x".repeat(96));
    metrics.recordErrorCode("A");
    metrics.recordErrorCode("A");
    const snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.errorCodes.total).toBe(3);
    expect(snapshot.errorCodes.counts["A"]).toBe(2);
    expect(snapshot.errorCodes.counts["x".repeat(96)]).toBe(1);
  });

  it("错误码映射达到上限后新码归入 OTHER，已存在码仍正常累加", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    reset(metrics);
    for (let index = 0; index < 128; index += 1) metrics.recordErrorCode("CODE_" + index);
    expect(Object.keys(metrics.getRuntimeMetrics().errorCodes.counts)).toHaveLength(128);

    metrics.recordErrorCode("OVERFLOW_1");
    let snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.errorCodes.counts.OTHER).toBe(1);
    expect(snapshot.errorCodes.counts.OVERFLOW_1).toBeUndefined();

    // OTHER 已存在时仍继续累加。
    metrics.recordErrorCode("OVERFLOW_2");
    snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.errorCodes.counts.OTHER).toBe(2);
    expect(snapshot.errorCodes.counts.OVERFLOW_2).toBeUndefined();

    // 已存在的错误码不走向 OTHER。
    metrics.recordErrorCode("CODE_0");
    snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.errorCodes.counts.CODE_0).toBe(2);
    expect(snapshot.errorCodes.counts.OTHER).toBe(2);
    expect(snapshot.errorCodes.total).toBe(131);
  });

  it("recordHttpRequest 清洗非法耗时、覆盖 5xx/慢请求/+Inf 桶与分位数兜底", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    reset(metrics);
    metrics.recordHttpRequest(200, Number.NaN);
    metrics.recordHttpRequest(200, Number.POSITIVE_INFINITY);
    metrics.recordHttpRequest(404, -5);
    metrics.recordHttpRequest(500, 0);
    metrics.recordHttpRequest(500, 20);
    metrics.recordHttpRequest(200, 20000);

    const snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.http.total).toBe(6);
    expect(snapshot.http.errors5xx).toBe(2);
    expect(snapshot.http.maxMs).toBe(20000);
    expect(snapshot.http.slowCount).toBe(1);
    expect(snapshot.http.byStatus).toEqual({ "200": 3, "404": 1, "500": 2 });
    // 0ms 占多数：p50 落在 <=1ms 桶；p95 超过所有有限桶，回退到 maxMs。
    expect(snapshot.http.p50Ms).toBe(1);
    expect(snapshot.http.p95Ms).toBe(20000);

    metrics.recordHttpRequest(200, 10);
    metrics.recordHttpRequest(200, 10);
    const after = metrics.getRuntimeMetrics();
    // 同一状态/桶再次计数仍保持累计。
    expect(after.http.byStatus["200"]).toBe(5);
    expect(after.http.total).toBe(8);
  });

  it("renderPrometheusMetrics 的 extras 缺省与部分提供均输出 0/对应值", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    reset(metrics);
    metrics.recordErrorCode('bad"code\\x\ny');
    metrics.recordHttpRequest(503, 1000);

    const defaults = metrics.renderPrometheusMetrics();
    expect(defaults).toContain("flymanager_error_log_window_count 0");
    expect(defaults).toContain("flymanager_instances_total 0");
    expect(defaults).toContain("flymanager_instances_running 0");
    expect(defaults).toContain('flymanager_classified_errors{code="bad\\"code\\\\x\\ny"} 1');
    expect(defaults).toContain('flymanager_http_request_duration_seconds_bucket{le="+Inf"} 1');

    const totalOnly = metrics.renderPrometheusMetrics({ instancesTotal: 4 });
    expect(totalOnly).toContain("flymanager_instances_total 4");
    expect(totalOnly).toContain("flymanager_instances_running 0");
    expect(totalOnly).toContain("flymanager_error_log_window_count 0");

    const runningOnly = metrics.renderPrometheusMetrics({ instancesRunning: 2, errorsWindowCount: 3 });
    expect(runningOnly).toContain("flymanager_instances_total 0");
    expect(runningOnly).toContain("flymanager_instances_running 2");
    expect(runningOnly).toContain("flymanager_error_log_window_count 3");
  });

  it("reset 后分位数返回 0，直方图各桶清零", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    metrics.recordHttpRequest(500, 2500);
    metrics.recordErrorCode("X");
    reset(metrics);
    const snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.http.total).toBe(0);
    expect(snapshot.http.p50Ms).toBe(0);
    expect(snapshot.http.p95Ms).toBe(0);
    expect(snapshot.http.avgMs).toBe(0);
    expect(snapshot.errorCodes.total).toBe(0);
    const text = metrics.renderPrometheusMetrics();
    expect(text).toContain('flymanager_http_request_duration_seconds_bucket{le="+Inf"} 0');
  });
});
