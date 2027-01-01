import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_ext_0 from "log4js";
import __fly_ext_1 from "node:path";
/**
 * log4js 初始化、有界日志与系统信息日志（platform 模块）。
 */

const MAX_LOG_MESSAGE_CHARS = 16384;
const MAX_LOG_MESSAGE_BYTES = 16384;
/** 错误率滚动窗口：最近 5 分钟（供 /healthz 的 errors.windowSec 使用）。 */
const ERROR_WINDOW_MS = 5 * 60 * 1000;
const ERROR_WINDOW_SEC = ERROR_WINDOW_MS / 1000;

import __fly_dep_0 from "./format-bounded-log.js";
import __fly_dep_1 from "./cpu-system-info.js";
import __fly_dep_2 from "./i18next-translate.js";
import __fly_dep_3 from "./prepare-private-log.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
{
  const log4js = __fly_ext_0 as unknown as {
    configure(options: Record<string, unknown>): void;
    getLogger(name: string): {
      info(...args: unknown[]): void;
      error(...args: unknown[]): void;
      warn(...args: unknown[]): void;
    };
  };
  const utils = __fly_dep_0;
  const systemInfoModule = __fly_dep_1;
  const path = __fly_ext_1;
  const i18n = __fly_dep_2;
  const logFile = __fly_dep_3;
  const logDir = "logs";
  const currentLog = path.join(logDir, "current.log");
  const sysinfoLog = path.join(logDir, "sysinfo.log");
  const maxLogSize = 1048576;

  /**
   * 进程内滚动错误计数（P1-B）：
   * - errorMetrics.timestamps 只保留最近 ERROR_WINDOW_MS 内 log.error 的时间戳，用于窗口计数；
   * - errorMetrics.total 为进程启动以来累计值。
   * 时间参数可注入（毫秒时间戳），便于确定性测试；默认 __fly_clock_0.now()。
   */
  const errorMetrics: { timestamps: number[]; total: number } = { timestamps: [], total: 0 };

  function resolveErrorClock(atMs?: number): number {
    return typeof atMs === "number" && Number.isFinite(atMs) ? atMs : __fly_clock_0.now();
  }

  function pruneErrorWindow(nowMs: number): void {
    const cutoff = nowMs - ERROR_WINDOW_MS;
    let drop = 0;
    while (drop < errorMetrics.timestamps.length && errorMetrics.timestamps[drop]! <= cutoff) {
      drop += 1;
    }
    if (drop > 0) {
      errorMetrics.timestamps.splice(0, drop);
    }
  }

  function recordErrorMetric(atMs?: number): void {
    const nowMs = resolveErrorClock(atMs);
    pruneErrorWindow(nowMs);
    errorMetrics.timestamps.push(nowMs);
    errorMetrics.total += 1;
  }

  function getErrorMetrics(atMs?: number): { windowSec: number; count: number; total: number } {
    pruneErrorWindow(resolveErrorClock(atMs));
    return { windowSec: ERROR_WINDOW_SEC, count: errorMetrics.timestamps.length, total: errorMetrics.total };
  }

  /** 清空计数（测试用；生产代码不应调用）。 */
  function resetErrorMetrics(): void {
    errorMetrics.timestamps.length = 0;
    errorMetrics.total = 0;
  }

  __fly_exp_0 = MAX_LOG_MESSAGE_CHARS;
  __fly_exp_1 = MAX_LOG_MESSAGE_BYTES;
  __fly_exp_2 = ERROR_WINDOW_MS;
  __fly_exp_3 = ERROR_WINDOW_SEC;
  __fly_exp_4 = recordErrorMetric;
  __fly_exp_5 = getErrorMetrics;
  __fly_exp_6 = resetErrorMetrics;

  function formatBoundedLogMessage(value: { data?: unknown } | null | undefined): string {
    return utils.formatBoundedLogData(value?.data, {
      maxBytes: MAX_LOG_MESSAGE_BYTES,
      maxChars: MAX_LOG_MESSAGE_CHARS,
    });
  }

  __fly_exp_7 = formatBoundedLogMessage;
  const tokens = { boundedMessage: formatBoundedLogMessage };
  const buildLayout = (pattern: string) => ({ type: "pattern", pattern, tokens });

  logFile.preparePrivateLogDirectory(logDir);
  for (const filePath of [currentLog, sysinfoLog]) {
    logFile.assertExistingLogFileSafe(filePath);
    logFile.preparePrivateLogFile(logDir, filePath);
  }

  log4js.configure({
    appenders: {
      out: {
        type: "stdout",
        layout: buildLayout("[%d{yyyy-MM-dd hh:mm:ss}] [DAEMON] [%[%p%]] %x{boundedMessage}"),
      },
      app: {
        type: "file",
        filename: currentLog,
        maxLogSize,
        backups: 2,
        layout: buildLayout("[%d{yyyy-MM-dd hh:mm:ss}] [DAEMON] [%p] %x{boundedMessage}"),
      },
      sys: {
        type: "file",
        filename: sysinfoLog,
        maxLogSize,
        backups: 2,
        layout: buildLayout("[%d{yyyy-MM-dd hh:mm:ss}] [DAEMON] [%p] %x{boundedMessage}"),
      },
    },
    categories: {
      default: { appenders: ["out", "app"], level: "info" },
      sysinfo: { appenders: ["sys"], level: "info" },
    },
  });

  const logger = log4js.getLogger("default");
  const sysinfoLogger = log4js.getLogger("sysinfo");
  const toInt = (value: unknown): number => parseInt(String(value));

  const timer = setInterval(() => {
    const info = systemInfoModule.systemInfo();
    if (!info) {
      return;
    }
    const memory = process.memoryUsage();
    const mb = 1048576;
    const text =
      "MEM: " +
      toInt((info.totalmem - info.freemem) / mb) +
      "MB/" +
      toInt(info.totalmem / mb) +
      "MB CPU: " +
      toInt(info.cpuUsage * 100) +
      "%";
    const heap = "Heap: " + toInt(memory.heapUsed / mb) + "MB/" + toInt(memory.heapTotal / mb) + "MB";
    const rss = "RSS: " + toInt(memory.rss / mb) + "MB";
    sysinfoLogger.info(["[" + i18n.$t("TXT_CODE_app.sysinfo") + "]", text, heap, rss].join(" "));
  }, 5000);
  timer.unref?.();

  // P1-B：包装 log.error 自动累计错误指标。仅旁路计数，日志输出/格式/级别仍由原方法完成
  // （调用已绑定的原函数，行为与包装前完全一致）。
  const originalError = logger.error.bind(logger);
  logger.error = function errorWithMetric(...args: unknown[]): unknown {
    try {
      recordErrorMetric();
    } catch {
      /* best-effort: 计数失败不得影响日志本身 */
    }
    return originalError(...args);
  };

  __fly_exp_8 = logger;
}
const __fly_api = {
  MAX_LOG_MESSAGE_CHARS: __fly_exp_0,
  MAX_LOG_MESSAGE_BYTES: __fly_exp_1,
  ERROR_WINDOW_MS: __fly_exp_2,
  ERROR_WINDOW_SEC: __fly_exp_3,
  recordErrorMetric: __fly_exp_4,
  getErrorMetrics: __fly_exp_5,
  resetErrorMetrics: __fly_exp_6,
  formatBoundedLogMessage: __fly_exp_7,
  default: __fly_exp_8,
};
export default __fly_api;
