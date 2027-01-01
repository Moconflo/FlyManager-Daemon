/**
 * 系统/请求统计单例（CPU 曲线、事件计数）（platform 模块）。
 */

interface SystemPoint {
  cpu: number;
  mem: number;
}

class Ring<T> {
  maxSize: number;
  buffer: T[];

  constructor(maxSize: number, value: T) {
    this.maxSize = maxSize;
    this.buffer = Array.from({ length: maxSize }, () => value);
  }

  push(value: T): void {
    while (this.buffer.length >= this.maxSize) {
      this.buffer.shift();
    }
    this.buffer.push(value);
  }

  getArray(): T[] {
    return this.buffer;
  }
}

function buildCpu(value: number): number {
  return Number((value * 100).toFixed(0));
}

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "./cpu-system-info.js";
let __fly_exp_0;
let __fly_exp_1;
{
  const asString = __fly_dep_0.asString;

  const utils = __fly_dep_1;

  class CpuStats {
    countMap = new Map<string, number>();
    systemChart = new Ring<SystemPoint>(200, { cpu: 0, mem: 0 });
    requestCount = 0;

    constructor() {
      this.scheduleSystemChartCollector();
    }

    addRequestCount(): void {
      this.requestCount = Math.min(Number.MAX_SAFE_INTEGER, this.requestCount + 1);
    }

    getSystemChartArray(): SystemPoint[] {
      return this.systemChart.getArray();
    }

    emitCountEvent(event: unknown): void {
      const key = asString(event);
      if (!key || Buffer.byteLength(key, "utf8") > 256) {
        return;
      }
      const count = this.countMap.get(key);
      if (count == null) {
        if (this.countMap.size < 256) {
          this.countMap.set(key, 1);
        }
      } else {
        this.countMap.set(key, Math.min(Number.MAX_SAFE_INTEGER, count + 1));
      }
    }

    eventCount(event: string): number | undefined {
      if (event && !(Buffer.byteLength(event, "utf8") > 256)) {
        return this.countMap.get(event);
      }
      return undefined;
    }

    emitLogEvent(_event: unknown, _level: unknown): void {
      new Date().toLocaleString();
    }

    scheduleSystemChartCollector(): void {
      const timer = setInterval(() => this.recordSystemChartPoint(), 3000);
      timer.unref?.();
    }

    recordSystemChartPoint(): void {
      const info = utils.systemInfo();
      this.systemChart.push(info ? { cpu: buildCpu(info.cpuUsage), mem: buildCpu(info.memUsage) } : { cpu: 0, mem: 0 });
    }
  }

  __fly_exp_0 = CpuStats;
  __fly_exp_1 = (): CpuStats => new CpuStats();
}
const __fly_api = {
  CpuStats: __fly_exp_0,
  createCpuStats: __fly_exp_1,
};
export default __fly_api;
