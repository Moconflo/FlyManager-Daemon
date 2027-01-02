/**
 * 容器资源统计采样（CPU/内存/网络）（containers 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { ClockPort, InstanceRuntime } from "@flymanager/contracts/types";
import type { InstanceStatsTarget } from "@flymanager/contracts/instance-targets";

const MAX_DOCKER_STATS_SAMPLE_SERIES = 16;
const DOCKER_STATS_INTERVAL_MS = 5000;

/** 采样器保存的上一轮计数（含毫秒时间戳）。 */
interface DockerRateSample {
  timestamp: number;
  [counter: string]: number | undefined;
}

/** 单块网卡的计数（docker stats `networks`）。 */
interface DockerNetworkInterfaceStats {
  rx_bytes?: number;
  tx_bytes?: number;
}

type DockerNetworks = Record<string, DockerNetworkInterfaceStats>;

/** docker stats 的 CPU 段。 */
interface DockerCpuStats {
  cpu_usage: { total_usage: number; percpu_usage?: number[] };
  system_cpu_usage: number;
  online_cpus?: number;
}

/** docker stats 的内存段。 */
interface DockerMemoryStats {
  usage: number;
  limit: number;
  stats: { cache?: number };
}

/** docker stats（`container.stats({ stream: false })`）中本模块用到的面。 */
interface DockerContainerStats {
  cpu_stats: DockerCpuStats;
  precpu_stats: DockerCpuStats;
  memory_stats: DockerMemoryStats;
  networks?: DockerNetworks;
}

/** 写入 `ctx.info` 的资源统计快照。 */
interface DockerStatsSnapshot {
  cpuUsage: number | undefined;
  rxBytes: number | undefined;
  txBytes: number | undefined;
  idleNetMs: number;
  memoryUsagePercent: number;
  memoryUsage: number;
  memoryLimit: number;
}

/** 统计采集器看到的实例（`process.pid` 为容器 ID）。 */
type DockerStatsContext = InstanceStatsTarget & {
  process?: InstanceRuntime["process"] & { pid?: number | string };
};

import __fly_dep_0 from "./max-builder-progress.js";
import __fly_dep_1 from "../instances/lifecycle/accumulate-idle-ms.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
{
  const docker = __fly_dep_0;
  const idle = __fly_dep_1;

  __fly_exp_0 = MAX_DOCKER_STATS_SAMPLE_SERIES;
  __fly_exp_1 = DOCKER_STATS_INTERVAL_MS;

  class DockerStatsRateSampler {
    samples = new Map<string, DockerRateSample>();
    clock: ClockPort;

    constructor(clock: ClockPort = __fly_clock_0) {
      this.clock = clock;
    }

    sample(
      key: string,
      counters: Record<string, number | undefined>,
      timestamp: number = this.clock.now()
    ): Record<string, number> {
      const rates: Record<string, number> = {};
      const previous = this.samples.get(key);
      if (previous) {
        const seconds = (timestamp - previous.timestamp) / 1000;
        if (seconds > 0) {
          for (const name in counters) {
            const current = counters[name];
            const before = previous[name];
            if (current !== undefined && before !== undefined) {
              rates[name] = Math.max(0, (current - before) / seconds);
            }
          }
        }
      }
      if (!this.samples.has(key) && this.samples.size >= MAX_DOCKER_STATS_SAMPLE_SERIES) {
        const oldest = this.samples.keys().next().value;
        if (oldest !== undefined) {
          this.samples.delete(oldest);
        }
      }
      this.samples.delete(key);
      this.samples.set(key, { ...counters, timestamp });
      return rates;
    }

    clear(): void {
      this.samples.clear();
    }
  }

  function selectDockerNetworkStats(networks: DockerNetworks | undefined): {
    shouldSample: boolean;
    counters: { rxBytes?: number | undefined; txBytes?: number | undefined };
  } {
    if (!networks || typeof networks !== "object") {
      return { shouldSample: false, counters: { rxBytes: undefined, txBytes: undefined } };
    }
    const iface = (() => {
      if (networks.eth0) {
        return networks.eth0;
      }
      for (const name of Object.keys(networks)) {
        if (name.startsWith("eth")) {
          return networks[name];
        }
      }
      const fallback = Object.keys(networks).find((name) => !name.startsWith("lo"));
      return fallback ? networks[fallback] : undefined;
    })();
    return {
      shouldSample: true,
      counters: {
        rxBytes: iface?.rx_bytes ?? undefined,
        txBytes: iface?.tx_bytes ?? undefined,
      },
    };
  }

  function calculateContainerUsage(stats: DockerContainerStats): number | undefined {
    if (!stats?.cpu_stats?.cpu_usage) {
      return undefined;
    }
    const totalUsage = stats.cpu_stats.cpu_usage.total_usage - stats.precpu_stats.cpu_usage.total_usage;
    const systemUsage = stats.cpu_stats.system_cpu_usage - stats.precpu_stats.system_cpu_usage;
    if (systemUsage > 0 && totalUsage > 0) {
      const cpuCount = Array.isArray(stats.cpu_stats.cpu_usage.percpu_usage)
        ? stats.cpu_stats.cpu_usage.percpu_usage.length
        : typeof stats.cpu_stats.online_cpus === "number"
          ? stats.cpu_stats.online_cpus
          : 1;
      return Math.ceil((totalUsage / systemUsage) * cpuCount * 100);
    }
    return 0;
  }

  function buildDockerStatsSnapshot(
    stats: DockerContainerStats,
    network: { rxBytes?: number | undefined; txBytes?: number | undefined },
    idleNetMs: number
  ): DockerStatsSnapshot {
    const memoryUsage = stats.memory_stats.usage - (stats.memory_stats.stats.cache ?? 0);
    return {
      cpuUsage: calculateContainerUsage(stats),
      rxBytes: network.rxBytes,
      txBytes: network.txBytes,
      idleNetMs,
      memoryUsagePercent: Math.ceil((memoryUsage / stats.memory_stats.limit) * 100),
      memoryUsage,
      memoryLimit: stats.memory_stats.limit,
    };
  }

  __fly_exp_2 = DockerStatsRateSampler;
  __fly_exp_3 = selectDockerNetworkStats;
  __fly_exp_4 = calculateContainerUsage;
  __fly_exp_5 = buildDockerStatsSnapshot;

  class DockerStatsCollector {
    status = 0;
    name = "DockerStats";
    task: ReturnType<typeof setInterval> | null = null;
    rateSampler: DockerStatsRateSampler;
    clock: ClockPort;
    zeroNetSince: number | null = null;
    updating = false;
    generation = 0;

    constructor(clock: ClockPort = __fly_clock_0) {
      this.clock = clock;
      this.rateSampler = new DockerStatsRateSampler(clock);
    }

    collectNetworkRates(networks: DockerNetworks | undefined): {
      rxBytes?: number | undefined;
      txBytes?: number | undefined;
    } {
      const selected = selectDockerNetworkStats(networks);
      return selected.shouldSample ? this.rateSampler.sample("network", selected.counters) : selected.counters;
    }

    async updateStats(
      containerId: string,
      ctx: DockerStatsContext,
      generation: number = this.generation
    ): Promise<void> {
      if (this.updating) {
        return;
      }
      this.updating = true;
      try {
        const container = DockerStatsCollector.defaultDocker.getContainer(containerId);
        const stats = await container.stats({ stream: false });
        if (generation !== this.generation) {
          return;
        }
        let network: { rxBytes?: number | undefined; txBytes?: number | undefined } = {
          rxBytes: undefined,
          txBytes: undefined,
        };
        try {
          network = this.collectNetworkRates(stats.networks);
        } catch {
          // best-effort: 统计采集失败不阻断
        }
        const idleResult = idle.accumulateIdleMs(network.rxBytes, network.txBytes, this.zeroNetSince, this.clock.now());
        this.zeroNetSince = idleResult.zeroSince;
        ctx.info = { ...ctx.info, ...buildDockerStatsSnapshot(stats, network, idleResult.idleNetMs) };
      } catch {
        // best-effort: 统计采集失败不阻断
      } finally {
        this.updating = false;
      }
    }

    async start(ctx: DockerStatsContext): Promise<void> {
      if (this.task) {
        clearInterval(this.task);
      }
      this.task = null;
      this.generation += 1;
      const generation = this.generation;
      this.rateSampler.clear();
      this.zeroNetSince = null;
      const containerId = String(ctx.process?.pid ?? "");
      if (containerId && ctx.config.docker?.image && ctx.config.processType === "docker") {
        this.task = setInterval(() => {
          void this.updateStats(containerId, ctx, generation);
        }, DOCKER_STATS_INTERVAL_MS);
        this.task.unref?.();
      }
    }

    async stop(ctx: DockerStatsContext): Promise<void> {
      this.generation += 1;
      if (this.task) {
        clearInterval(this.task);
        this.task = null;
      }
      this.rateSampler.clear();
      this.zeroNetSince = null;
      ctx.info = {
        ...ctx.info,
        cpuUsage: undefined,
        rxBytes: undefined,
        txBytes: undefined,
        idleNetMs: undefined,
        memoryUsagePercent: undefined,
        readBytes: undefined,
        writeBytes: undefined,
      };
    }

    static defaultDocker = new docker.DefaultDocker();
  }

  __fly_exp_6 = DockerStatsCollector;
}
const __fly_api = {
  MAX_DOCKER_STATS_SAMPLE_SERIES: __fly_exp_0,
  DOCKER_STATS_INTERVAL_MS: __fly_exp_1,
  DockerStatsRateSampler: __fly_exp_2,
  selectDockerNetworkStats: __fly_exp_3,
  calculateContainerUsage: __fly_exp_4,
  buildDockerStatsSnapshot: __fly_exp_5,
  default: __fly_exp_6,
};
export default __fly_api;
