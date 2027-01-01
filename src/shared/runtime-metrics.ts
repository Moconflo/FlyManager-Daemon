/**
 * 运行时指标（进程内聚合）：错误码计数、HTTP 请求耗时/分位数、进程内存与 Prometheus 文本。
 *
 * 只保存聚合计数，不记录路径、查询参数或请求体；`/healthz` 与 `/metrics` 只输出这些聚合值。
 * 该模块是观测设施（与 log4js 错误窗口计数并列），不参与业务逻辑；测试可 reset。
 */

const HTTP_SLOW_MS = 1000;
const MAX_ERROR_CODE_KEYS = 128;
/** 毫秒桶上界；最后一个 +Inf 桶单独计数。 */
const HTTP_BUCKETS_MS = [1, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];

interface PrometheusExtras {
  instancesTotal?: number;
  instancesRunning?: number;
  errorsWindowCount?: number;
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  let errorCodeTotal = 0;
  const errorCodes = new Map<string, number>();
  let httpTotal = 0;
  let httpErrors5xx = 0;
  let httpDurationSumMs = 0;
  let httpDurationMaxMs = 0;
  let httpSlowCount = 0;
  const httpByStatus = new Map<string, number>();
  const httpBuckets: number[] = new Array<number>(HTTP_BUCKETS_MS.length + 1).fill(0);

  function percentileMs(percentile: number): number {
    if (httpTotal === 0) return 0;
    const target = Math.ceil(httpTotal * percentile);
    let cumulative = 0;
    for (let index = 0; index < HTTP_BUCKETS_MS.length; index += 1) {
      cumulative += httpBuckets[index] || 0;
      if (cumulative >= target) return Math.round((HTTP_BUCKETS_MS[index] || 0) * 100) / 100;
    }
    return Math.round(httpDurationMaxMs * 100) / 100;
  }

  function escapeLabel(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/"/g, '\\"');
  }

  __fly_exp_0 = function recordErrorCode(code: string): void {
    if (typeof code !== "string" || code.length === 0 || code.length > 96) return;
    errorCodeTotal += 1;
    if (!errorCodes.has(code) && errorCodes.size >= MAX_ERROR_CODE_KEYS) {
      errorCodes.set("OTHER", (errorCodes.get("OTHER") || 0) + 1);
      return;
    }
    errorCodes.set(code, (errorCodes.get(code) || 0) + 1);
  };
  __fly_exp_1 = function recordHttpRequest(status: number, durationMs: number): void {
    const safeDuration = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0;
    httpTotal += 1;
    if (status >= 500) httpErrors5xx += 1;
    httpDurationSumMs += safeDuration;
    if (safeDuration > httpDurationMaxMs) httpDurationMaxMs = safeDuration;
    if (safeDuration >= HTTP_SLOW_MS) httpSlowCount += 1;
    const statusKey = String(Math.trunc(status));
    httpByStatus.set(statusKey, (httpByStatus.get(statusKey) || 0) + 1);
    let bucket = 0;
    while (bucket < HTTP_BUCKETS_MS.length && safeDuration > (HTTP_BUCKETS_MS[bucket] || 0)) bucket += 1;
    httpBuckets[bucket] = (httpBuckets[bucket] || 0) + 1;
  };
  __fly_exp_2 = function getRuntimeMetrics() {
    const memory = process.memoryUsage();
    const byStatus: Record<string, number> = {};
    for (const [status, count] of httpByStatus) byStatus[status] = count;
    const counts: Record<string, number> = {};
    for (const [code, count] of errorCodes) counts[code] = count;
    return {
      process: {
        rssBytes: memory.rss,
        heapUsedBytes: memory.heapUsed,
        heapTotalBytes: memory.heapTotal,
        externalBytes: memory.external,
        uptimeSec: Math.max(0, Math.floor(process.uptime())),
      },
      http: {
        scope: "process-start",
        total: httpTotal,
        errors5xx: httpErrors5xx,
        avgMs: httpTotal > 0 ? Math.round((httpDurationSumMs / httpTotal) * 100) / 100 : 0,
        maxMs: Math.round(httpDurationMaxMs * 100) / 100,
        p50Ms: percentileMs(0.5),
        p95Ms: percentileMs(0.95),
        slowMs: HTTP_SLOW_MS,
        slowCount: httpSlowCount,
        byStatus,
      },
      errorCodes: {
        scope: "process-start",
        total: errorCodeTotal,
        counts,
      },
    };
  };
  /**
   * Prometheus text exposition（0.0.4）。仅聚合值，无路径/查询/实例名。
   * `extra` 由组合根提供实例与 log4js 窗口计数；缺失时按 0 输出。
   */
  __fly_exp_3 = function renderPrometheusMetrics(extra: PrometheusExtras = {}): string {
    const memory = process.memoryUsage();
    const lines: string[] = [];
    const add = (name: string, type: "counter" | "gauge", help: string, samples: string[]): void => {
      lines.push(`# HELP ${name} ${help}`);
      lines.push(`# TYPE ${name} ${type}`);
      for (const sample of samples) lines.push(sample);
    };
    const statuses = [...httpByStatus.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    add("flymanager_http_requests_total", "counter", "Total HTTP requests recorded since process start.", [
      ...statuses.map(([status, count]) => `flymanager_http_requests_total{status="${escapeLabel(status)}"} ${count}`),
    ]);
    add("flymanager_http_errors_5xx_total", "counter", "HTTP responses with status >= 500.", [
      `flymanager_http_errors_5xx_total ${httpErrors5xx}`,
    ]);
    add("flymanager_http_slow_requests_total", "counter", "HTTP requests with duration >= 1000ms.", [
      `flymanager_http_slow_requests_total ${httpSlowCount}`,
    ]);
    const histogramSamples: string[] = [];
    let cumulative = 0;
    for (let index = 0; index < HTTP_BUCKETS_MS.length; index += 1) {
      cumulative += httpBuckets[index] || 0;
      histogramSamples.push(
        `flymanager_http_request_duration_seconds_bucket{le="${(HTTP_BUCKETS_MS[index] || 0) / 1000}"} ${cumulative}`
      );
    }
    cumulative += httpBuckets[HTTP_BUCKETS_MS.length] || 0;
    histogramSamples.push(`flymanager_http_request_duration_seconds_bucket{le="+Inf"} ${cumulative}`);
    histogramSamples.push(`flymanager_http_request_duration_seconds_sum ${(httpDurationSumMs / 1000).toFixed(6)}`);
    histogramSamples.push(`flymanager_http_request_duration_seconds_count ${httpTotal}`);
    add(
      "flymanager_http_request_duration_seconds",
      "counter",
      "HTTP request duration histogram (seconds); use histogram_quantile for p50/p95.",
      histogramSamples
    );
    add("flymanager_classified_errors_total", "counter", "AppError constructions since process start.", [
      `flymanager_classified_errors_total ${errorCodeTotal}`,
    ]);
    const errorSamples = [...errorCodes.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([code, count]) => `flymanager_classified_errors{code="${escapeLabel(code)}"} ${count}`);
    add("flymanager_classified_errors", "counter", "AppError constructions by error code.", errorSamples);
    add(
      "flymanager_error_log_window_count",
      "gauge",
      "log4js error-log count in the rolling window (independent from classified error codes).",
      [`flymanager_error_log_window_count ${extra.errorsWindowCount ?? 0}`]
    );
    add("flymanager_instances_total", "gauge", "Instances known to the instance task table.", [
      `flymanager_instances_total ${extra.instancesTotal ?? 0}`,
    ]);
    add("flymanager_instances_running", "gauge", "Instances whose status is running.", [
      `flymanager_instances_running ${extra.instancesRunning ?? 0}`,
    ]);
    add("flymanager_process_resident_memory_bytes", "gauge", "Resident set size.", [
      `flymanager_process_resident_memory_bytes ${memory.rss}`,
    ]);
    add("flymanager_process_heap_used_bytes", "gauge", "V8 heap used bytes.", [
      `flymanager_process_heap_used_bytes ${memory.heapUsed}`,
    ]);
    add("flymanager_process_heap_total_bytes", "gauge", "V8 heap total bytes.", [
      `flymanager_process_heap_total_bytes ${memory.heapTotal}`,
    ]);
    add("flymanager_process_external_bytes", "gauge", "V8 external memory bytes.", [
      `flymanager_process_external_bytes ${memory.external}`,
    ]);
    add("flymanager_process_uptime_seconds", "gauge", "Process uptime seconds.", [
      `flymanager_process_uptime_seconds ${process.uptime().toFixed(3)}`,
    ]);
    return lines.join("\n") + "\n";
  };
  /** 清空计数（测试用；生产代码不应调用）。 */
  __fly_exp_4 = function resetRuntimeMetricsForTests(): void {
    errorCodeTotal = 0;
    errorCodes.clear();
    httpTotal = 0;
    httpErrors5xx = 0;
    httpDurationSumMs = 0;
    httpDurationMaxMs = 0;
    httpSlowCount = 0;
    httpByStatus.clear();
    httpBuckets.fill(0);
  };
}
const __fly_api = {
  recordErrorCode: __fly_exp_0,
  recordHttpRequest: __fly_exp_1,
  getRuntimeMetrics: __fly_exp_2,
  renderPrometheusMetrics: __fly_exp_3,
  resetRuntimeMetricsForTests: __fly_exp_4,
};
export default __fly_api;
