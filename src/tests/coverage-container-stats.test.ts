/**
 * 覆盖率补充：containers/cpu-max-stats（纯函数 + DockerStatsCollector）。
 * 使用真实模块与内存 stats，不访问 Docker/网络。
 */
import { describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import * as path from "node:path";

const requireCjs = createRequire(path.join(process.cwd(), "package.json"));
const runtime = requireCjs("./dist/ts/runtime.js") as {
  createIsolatedTestLoader(config?: { entry: string }): (spec: string) => unknown;
};
const req = runtime.createIsolatedTestLoader();
function api<T>(spec: string): T {
  return req(spec) as T;
}

interface NetworkStats {
  rx_bytes?: number;
  tx_bytes?: number;
}
interface CollectResult {
  shouldSample?: boolean;
  rxBytes?: number | undefined;
  txBytes?: number | undefined;
  counters?: { rxBytes?: number | undefined; txBytes?: number | undefined };
}
interface StatsLike {
  cpu_stats: {
    cpu_usage: { total_usage: number; percpu_usage?: number[] };
    system_cpu_usage: number;
    online_cpus?: number;
  };
  precpu_stats: { cpu_usage: { total_usage: number }; system_cpu_usage: number };
  memory_stats: { usage: number; limit: number; stats: { cache?: number } };
  networks?: Record<string, NetworkStats>;
}
interface SamplerLike {
  samples: Map<string, unknown>;
  sample(key: string, counters: Record<string, number | undefined>, timestamp?: number): Record<string, number>;
  clear(): void;
}
interface CollectorLike {
  task: ReturnType<typeof setInterval> | null;
  updating: boolean;
  generation: number;
  rateSampler: SamplerLike;
  collectNetworkRates(networks: Record<string, NetworkStats>): CollectResult;
  updateStats(containerId: string, ctx: { info?: Record<string, unknown> }, generation?: number): Promise<void>;
  start(ctx: unknown): Promise<void>;
  stop(ctx: unknown): Promise<void>;
}
interface CpuModule {
  MAX_DOCKER_STATS_SAMPLE_SERIES: number;
  DOCKER_STATS_INTERVAL_MS: number;
  selectDockerNetworkStats(networks: unknown): CollectResult;
  calculateContainerUsage(stats: StatsLike): number | undefined;
  buildDockerStatsSnapshot(stats: StatsLike, network: CollectResult, idleNetMs: number): Record<string, unknown>;
  DockerStatsRateSampler: new () => SamplerLike;
  default: { new (): CollectorLike; defaultDocker: unknown };
}

const mod = api<CpuModule>("containers/cpu-max-stats");

function makeStats(overrides: Partial<StatsLike> = {}): StatsLike {
  return {
    cpu_stats: { cpu_usage: { total_usage: 200, percpu_usage: [1, 1] }, system_cpu_usage: 2000 },
    precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
    memory_stats: { usage: 1000, limit: 2000, stats: { cache: 100 } },
    networks: { eth0: { rx_bytes: 100, tx_bytes: 200 } },
    ...overrides,
  };
}

describe("覆盖率补充：containers/cpu-max-stats", () => {
  it("selectDockerNetworkStats 处理空值、eth0/eth*、非 lo 回退与 lo-only", () => {
    expect(mod.selectDockerNetworkStats(null)).toEqual({
      shouldSample: false,
      counters: { rxBytes: undefined, txBytes: undefined },
    });
    expect(mod.selectDockerNetworkStats("x")).toEqual({
      shouldSample: false,
      counters: { rxBytes: undefined, txBytes: undefined },
    });
    expect(
      mod.selectDockerNetworkStats({ eth0: { rx_bytes: 1, tx_bytes: 2 }, eth1: { rx_bytes: 3 } }).counters?.rxBytes
    ).toBe(1);
    expect(mod.selectDockerNetworkStats({ eth1: { rx_bytes: 3, tx_bytes: 4 } }).counters?.rxBytes).toBe(3);
    expect(mod.selectDockerNetworkStats({ br0: { rx_bytes: 5 } }).counters?.rxBytes).toBe(5);
    expect(mod.selectDockerNetworkStats({ lo: { rx_bytes: 9 } })).toEqual({
      shouldSample: true,
      counters: { rxBytes: undefined, txBytes: undefined },
    });
    expect(mod.selectDockerNetworkStats({})).toEqual({
      shouldSample: true,
      counters: { rxBytes: undefined, txBytes: undefined },
    });
  });

  it("calculateContainerUsage 覆盖缺失 CPU、零 system、percpu/online/默认 1 与负增量", () => {
    expect(mod.calculateContainerUsage(makeStats({ cpu_stats: undefined as never }))).toBeUndefined();
    expect(
      mod.calculateContainerUsage(
        makeStats({
          cpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
          precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
        })
      )
    ).toBe(0);
    expect(mod.calculateContainerUsage(makeStats())).toBe(20);
    expect(
      mod.calculateContainerUsage(
        makeStats({
          cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 2000, online_cpus: 4 },
          precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
        })
      )
    ).toBe(40);
    expect(
      mod.calculateContainerUsage(
        makeStats({
          cpu_stats: { cpu_usage: { total_usage: 200 }, system_cpu_usage: 2000 },
          precpu_stats: { cpu_usage: { total_usage: 100 }, system_cpu_usage: 1000 },
        })
      )
    ).toBe(10);
  });

  it("buildDockerStatsSnapshot 计算内存百分比与 CPU/网络字段", () => {
    const snapshot = mod.buildDockerStatsSnapshot(makeStats(), { shouldSample: true, rxBytes: 10, txBytes: 20 }, 1234);
    expect(snapshot).toMatchObject({
      cpuUsage: 20,
      rxBytes: 10,
      txBytes: 20,
      idleNetMs: 1234,
      memoryUsage: 900,
      memoryUsagePercent: 45,
      memoryLimit: 2000,
    });
    const noCache = mod.buildDockerStatsSnapshot(
      makeStats({ memory_stats: { usage: 1000, limit: 2000, stats: {} } }),
      { shouldSample: true },
      0
    );
    expect(noCache.memoryUsagePercent).toBe(50);
  });

  it("DockerStatsRateSampler：首采样/速率/零时间/负增量/淘汰/clear", () => {
    const sampler = new mod.DockerStatsRateSampler();
    expect(sampler.sample("k", { a: 10 }, 1000)).toEqual({});
    expect(sampler.sample("k", { a: 20, b: 5 }, 2000)).toEqual({ a: 10 });
    expect(sampler.sample("k", { a: 30 }, 2000)).toEqual({});
    expect(sampler.sample("k", { a: 25 }, 3000)).toEqual({ a: 0 });
    for (let index = 0; index < mod.MAX_DOCKER_STATS_SAMPLE_SERIES; index += 1) {
      sampler.sample("key" + index, { a: index }, 10000 + index);
    }
    expect(sampler.samples.size).toBe(mod.MAX_DOCKER_STATS_SAMPLE_SERIES);
    sampler.sample("new", { a: 1 }, 20000);
    expect(sampler.samples.size).toBe(mod.MAX_DOCKER_STATS_SAMPLE_SERIES);
    expect(sampler.samples.has("key0")).toBe(false);
    sampler.clear();
    expect(sampler.samples.size).toBe(0);
  });

  it("DockerStatsCollector：updateStats 成功/代际不匹配/并发更新/错误与网络失败", async () => {
    const collector = new mod.default();
    const ctx: { info?: Record<string, unknown> } = { info: { existing: 1 } };
    mod.default.defaultDocker = {
      getContainer: () => ({ stats: async () => makeStats() }),
    };
    await collector.updateStats("c1", ctx);
    expect(ctx.info).toMatchObject({ existing: 1, cpuUsage: 20, memoryUsage: 900, memoryUsagePercent: 45 });
    expect(mod.default.defaultDocker).toBeTruthy();

    const before = { ...ctx.info };
    collector.generation = 5;
    await collector.updateStats("c1", ctx, 4);
    expect(ctx.info).toEqual(before);

    collector.updating = true;
    await collector.updateStats("c1", ctx);
    expect(collector.updating).toBe(true);
    collector.updating = false;

    mod.default.defaultDocker = {
      getContainer: () => {
        throw new Error("docker down");
      },
    };
    await collector.updateStats("c1", ctx);
    expect(ctx.info).toEqual(before);

    mod.default.defaultDocker = {
      getContainer: () => ({
        stats: async () =>
          makeStats({
            networks: {
              get eth0(): NetworkStats {
                throw new Error("net down");
              },
            },
          } as unknown as StatsLike),
      }),
    };
    await collector.updateStats("c1", ctx);
    expect((ctx.info as Record<string, unknown>).cpuUsage).toBe(20);
  });

  it("DockerStatsCollector：collectNetworkRates/start/stop 与定时器", async () => {
    const collector = new mod.default();
    expect(collector.collectNetworkRates({ eth0: { rx_bytes: 1, tx_bytes: 2 } })).toBeTruthy();
    expect(collector.collectNetworkRates({ lo: { rx_bytes: 1 } })).toEqual({ rxBytes: undefined, txBytes: undefined });

    const dockerCtx = {
      info: { x: 1 },
      process: { pid: "container-1" },
      config: { docker: { image: "alpine" }, processType: "docker" },
    };
    await collector.start(dockerCtx);
    expect(collector.task).not.toBeNull();
    await collector.stop(dockerCtx);
    expect(collector.task).toBeNull();
    expect((dockerCtx.info as Record<string, unknown>).cpuUsage).toBeUndefined();

    await collector.start({
      info: {},
      process: { pid: "" },
      config: { docker: { image: "alpine" }, processType: "docker" },
    });
    expect(collector.task).toBeNull();
    await collector.start({ info: {}, process: { pid: "p" }, config: { processType: "general" } });
    expect(collector.task).toBeNull();

    const fakeTimer = setInterval(() => {}, 1000);
    collector.task = fakeTimer;
    await collector.start({ info: {}, process: { pid: "" }, config: {} });
    expect(collector.task).toBeNull();
    vi.useRealTimers();
  });
});
