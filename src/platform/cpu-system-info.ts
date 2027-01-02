import __fly_ext_0 from "@flymanager/runtime-ports/fs";
import __fly_ext_1 from "os";
import __fly_ext_2 from "os-utils";
/**
 * 系统信息（CPU/内存）周期采集（platform 模块）。
 */

/** `os-utils`（无类型声明）的最小面：仅使用 cpuUsage。 */
interface OsUtilsModule {
  cpuUsage(callback: (value: number) => void): void;
}

interface SystemInfo {
  type: string;
  hostname: string;
  platform: string;
  release: string;
  uptime: number;
  cwd: string;
  loadavg: number[];
  freemem: number;
  cpuUsage: number;
  memUsage: number;
  totalmem: number;
  processCpu: number;
  processMem: number;
}

let __fly_exp_0;
{
  const os = __fly_ext_1;
  const osUtils = __fly_ext_2 as OsUtilsModule;
  const fs = __fly_ext_0;

  const info: SystemInfo = {
    type: os.type(),
    hostname: os.hostname(),
    platform: os.platform(),
    release: os.release(),
    uptime: os.uptime(),
    cwd: process.cwd(),
    loadavg: os.loadavg(),
    freemem: 0,
    cpuUsage: 0,
    memUsage: 0,
    totalmem: 0,
    processCpu: 0,
    processMem: 0,
  };

  function updateCpu(): void {
    try {
      // Termux/部分容器 os.cpus() 返回空数组，os-utils 会在内部读取 undefined.times 抛错。
      if (typeof os.cpus === "function" && os.cpus().length === 0) {
        info.cpuUsage = 0;
        return;
      }
      osUtils.cpuUsage((value: number) => (info.cpuUsage = value));
    } catch {
      info.cpuUsage = 0;
    }
  }

  function updateMem(): void {
    const totalmem = os.totalmem();
    const freemem = os.freemem();
    info.freemem = freemem;
    info.totalmem = totalmem;
    info.memUsage = (totalmem - freemem) / totalmem;
    updateCpu();
  }

  function readLinuxMeminfo(): void {
    try {
      const values: Record<string, number> = {};
      fs.readFileSync("/proc/meminfo", { encoding: "utf-8" })
        .split("\n")
        .forEach((line: string) => {
          const parts = line.split(":");
          if (parts.length !== 2) {
            return;
          }
          const key = parts[0]!.replace(/ /gim, "").replace(/\t/gim, "").trim().toLowerCase();
          const raw = parts[1]!
            .replace(/ /gim, "")
            .replace(/\t/gim, "")
            .trim()
            .toLowerCase()
            .replace(/kb/gim, "")
            .replace(/mb/gim, "")
            .replace(/gb/gim, "");
          const parsed = parseInt(raw);
          values[key] = isNaN(parsed) ? 0 : parsed;
        });
      info.freemem = (values.memavailable ?? values.memfree ?? 0) * 1024;
      info.totalmem = (values.memtotal ?? 0) * 1024;
      info.memUsage = (info.totalmem - info.freemem) / info.totalmem;
      updateCpu();
    } catch {
      updateMem();
    }
  }

  const timer = setInterval(() => {
    if (os.platform() === "linux") {
      readLinuxMeminfo();
    } else {
      updateMem();
    }
  }, 3000);
  timer.unref?.();

  __fly_exp_0 = function systemInfo(): SystemInfo {
    return info;
  };
}
const __fly_api = {
  systemInfo: __fly_exp_0,
};
export default __fly_api;
