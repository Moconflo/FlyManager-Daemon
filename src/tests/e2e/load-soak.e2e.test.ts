/**
 * 并发/短时稳定性 E2E：对运行中的 daemon /healthz 施加并发请求。
 * 需要设置 FLYMANAGER_E2E_BASE_URL（如 http://127.0.0.1:11522）；未设置时本文件跳过。
 */
import * as http from "node:http";
import { describe, expect, it } from "vitest";

const baseUrl = process.env.FLYMANAGER_E2E_BASE_URL;
const durationSec = Number(process.env.FLYMANAGER_E2E_LOAD_SECONDS || "15");
const concurrency = Number(process.env.FLYMANAGER_E2E_LOAD_CONCURRENCY || "24");

describe.skipIf(!baseUrl)("E2E: 并发与短时稳定性", () => {
  it(
    `并发 ${concurrency} 持续 ${durationSec}s 访问 /healthz 无错误`,
    async () => {
      const url = new URL("/healthz", baseUrl!);
      const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });
      const latencies: number[] = [];
      const statuses: Record<string, number> = {};
      let errors = 0;
      const deadline = Date.now() + durationSec * 1000;
      const worker = async (): Promise<void> => {
        while (Date.now() < deadline) {
          const startedAt = performance.now();
          await new Promise<void>((resolve) => {
            let settled = false;
            const done = (): void => {
              if (!settled) {
                settled = true;
                resolve();
              }
            };
            const request = http.get(url, { agent, timeout: 5000 }, (response) => {
              response.resume();
              response.on("end", () => {
                statuses[String(response.statusCode)] = (statuses[String(response.statusCode)] ?? 0) + 1;
                latencies.push(performance.now() - startedAt);
                done();
              });
            });
            request.on("error", () => {
              errors += 1;
              done();
            });
            request.on("timeout", () => {
              request.destroy();
              errors += 1;
              done();
            });
          });
        }
      };
      await Promise.all(Array.from({ length: concurrency }, () => worker()));
      agent.destroy();
      latencies.sort((a, b) => a - b);
      const total = latencies.length + errors;
      const p95 = latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * 0.95))] ?? 0;
      console.log(
        `[e2e-load] total=${total} ok=${latencies.length} errors=${errors} rps=${(total / durationSec).toFixed(1)} ` +
          `p95=${p95.toFixed(1)}ms statuses=${JSON.stringify(statuses)}`
      );
      expect(errors).toBe(0);
      expect(latencies.length).toBeGreaterThan(0);
      expect(statuses["200"] ?? 0).toBeGreaterThan(0);
      expect(p95).toBeLessThan(1000);
    },
    // 3600s soak 实测 3626s：+20s 缓冲不足（曾导致负载已完成但测试超时）；预留 180s 启动/收尾/GC 抖动。
    Math.max(60000, durationSec * 1000 + 180_000)
  );
});
