/**
 * 运行时指标测试：HTTP 聚合、进程内存、AppError 错误码计数与 reset。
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
  };
}

describe("运行时指标", () => {
  it("HTTP 聚合、错误码计数与进程指标可读且可 reset", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    const appError = api<{ AppError: new (code: string, message: string) => Error }>("shared/app-error");
    metrics.resetRuntimeMetricsForTests();
    metrics.recordHttpRequest(200, 10);
    metrics.recordHttpRequest(200, 20);
    metrics.recordHttpRequest(500, 1500);
    metrics.recordHttpRequest(404, -5);
    new appError.AppError("UPLOAD_LEASE_EXPIRED", "expired");
    new appError.AppError("UPLOAD_LEASE_EXPIRED", "expired again");
    new appError.AppError("FILE_NO_FILE", "missing");
    metrics.recordErrorCode("CUSTOM_CODE");
    metrics.recordErrorCode("");

    const snapshot = metrics.getRuntimeMetrics();
    expect(snapshot.process.rssBytes).toBeGreaterThan(0);
    expect(snapshot.process.heapUsedBytes).toBeGreaterThan(0);
    expect(snapshot.process.uptimeSec).toBeGreaterThanOrEqual(0);
    expect(snapshot.http.scope).toBe("process-start");
    expect(snapshot.http.total).toBe(4);
    expect(snapshot.http.errors5xx).toBe(1);
    expect(snapshot.http.avgMs).toBe(382.5);
    expect(snapshot.http.maxMs).toBe(1500);
    // 分位数由毫秒桶上界近似：排序后为 0/10/20/1500 → p50=10ms，p95 落在 2500ms 桶。
    expect(snapshot.http.p50Ms).toBe(10);
    expect(snapshot.http.p95Ms).toBe(2500);
    expect(snapshot.http.slowMs).toBe(1000);
    expect(snapshot.http.slowCount).toBe(1);
    expect(snapshot.http.byStatus).toEqual({ "200": 2, "500": 1, "404": 1 });
    expect(snapshot.errorCodes.scope).toBe("process-start");
    expect(snapshot.errorCodes.total).toBe(4);
    expect(snapshot.errorCodes.counts).toEqual({
      UPLOAD_LEASE_EXPIRED: 2,
      FILE_NO_FILE: 1,
      CUSTOM_CODE: 1,
    });

    metrics.resetRuntimeMetricsForTests();
    const cleared = metrics.getRuntimeMetrics();
    expect(cleared.http.total).toBe(0);
    expect(cleared.http.byStatus).toEqual({});
    expect(cleared.http.p50Ms).toBe(0);
    expect(cleared.http.p95Ms).toBe(0);
    expect(cleared.errorCodes.total).toBe(0);
    expect(cleared.errorCodes.counts).toEqual({});
  });

  it("Prometheus 文本聚合包含状态、直方图、错误码、进程与可注入的实例/窗口计数", () => {
    const metrics = api<MetricsModule>("shared/runtime-metrics");
    metrics.resetRuntimeMetricsForTests();
    metrics.recordHttpRequest(200, 10);
    metrics.recordHttpRequest(200, 20);
    metrics.recordHttpRequest(500, 1500);
    metrics.recordHttpRequest(404, -5);
    new (api<{ AppError: new (code: string, message: string) => Error }>("shared/app-error").AppError)(
      "FILE_NO_FILE",
      "missing"
    );
    const text = metrics.renderPrometheusMetrics({ instancesTotal: 3, instancesRunning: 1, errorsWindowCount: 2 });
    expect(text).toContain('flymanager_http_requests_total{status="200"} 2');
    expect(text).toContain('flymanager_http_requests_total{status="500"} 1');
    expect(text).toContain("flymanager_http_errors_5xx_total 1");
    expect(text).toContain("flymanager_http_slow_requests_total 1");
    expect(text).toContain('flymanager_http_request_duration_seconds_bucket{le="0.001"} 1');
    expect(text).toContain('flymanager_http_request_duration_seconds_bucket{le="0.01"} 2');
    expect(text).toContain('flymanager_http_request_duration_seconds_bucket{le="2.5"} 4');
    expect(text).toContain('flymanager_http_request_duration_seconds_bucket{le="+Inf"} 4');
    expect(text).toContain("flymanager_http_request_duration_seconds_count 4");
    expect(text).toContain("flymanager_classified_errors_total 1");
    expect(text).toContain('flymanager_classified_errors{code="FILE_NO_FILE"} 1');
    expect(text).toContain("flymanager_error_log_window_count 2");
    expect(text).toContain("flymanager_instances_total 3");
    expect(text).toContain("flymanager_instances_running 1");
    expect(text).toContain("flymanager_process_resident_memory_bytes ");
    expect(text.endsWith("\n")).toBe(true);
    metrics.resetRuntimeMetricsForTests();
  });
});
