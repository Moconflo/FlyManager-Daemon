/**
 * 实例重启保护（窗口计数、触发禁用、状态与重置）。
 *
 * 从 `instances/lifecycle/instance-base` 抽出的重启保护逻辑；实例通过上下文注入
 * 配置存储/输出/全局配置，保持原有公开方法行为不变。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { InstanceConfig, RestartProtectionConfig, RestartProtectionOverrides } from "@flymanager/contracts/types";

interface RestartProtectionContext {
  instanceUuid: string;
  config: InstanceConfig;
  println(level: string, message: string): void;
  storeConfig(): void;
  maxHistoryEntries: number;
  maxRestartWindowMinutes: number;
  globalRestartProtectionConfig?: { enabled?: boolean; timeWindowMinutes?: number; maxRestarts?: number } | undefined;
  restartStopMessage?: string | undefined;
  now?: (() => number) | undefined;
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
{
  function initRestartProtection(ctx: RestartProtectionContext): void {
    if (!ctx.config.eventTask.restartProtection) {
      ctx.config.eventTask.restartProtection = {
        enabled: true,
        restartHistory: [],
        protectionTriggered: false,
        triggeredAt: undefined,
        totalRestarts: 0,
      };
      return;
    }
    const restartProtection = ctx.config.eventTask.restartProtection;
    restartProtection.restartHistory = Array.isArray(restartProtection.restartHistory)
      ? restartProtection.restartHistory
          .slice(-ctx.maxHistoryEntries)
          .filter((item3) => Number.isFinite(item3) && item3 >= 0)
      : [];
    restartProtection.totalRestarts = Math.max(
      0,
      Math.min(Number.MAX_SAFE_INTEGER, Math.floor(Number(restartProtection.totalRestarts) || 0))
    );
    restartProtection.protectionTriggered = restartProtection.protectionTriggered === true;
  }
  function shouldTriggerRestartProtection(ctx: RestartProtectionContext): boolean {
    initRestartProtection(ctx);
    const restartProtection2 = ctx.config.eventTask.restartProtection;
    const restartProtectionConfig = getRestartProtectionConfig(ctx);
    restartProtection2.enabled = restartProtectionConfig.enabled;
    if (!restartProtectionConfig.enabled) {
      if (restartProtection2.protectionTriggered || restartProtection2.restartHistory.length) {
        restartProtection2.protectionTriggered = false;
        restartProtection2.triggeredAt = undefined;
        restartProtection2.restartHistory = [];
        ctx.storeConfig();
      }
      return false;
    }
    if (restartProtection2.protectionTriggered) {
      return true;
    }
    const timestamp = ctx.now?.() ?? __fly_clock_0.now();
    const value34 = restartProtectionConfig.timeWindowMinutes * 60 * 1000;
    restartProtection2.restartHistory = restartProtection2.restartHistory.filter(
      (item4) => timestamp - item4 < value34
    );
    return restartProtection2.restartHistory.length >= restartProtectionConfig.maxRestarts;
  }
  function triggerRestartProtection(ctx: RestartProtectionContext): void {
    initRestartProtection(ctx);
    const restartProtection3 = ctx.config.eventTask.restartProtection;
    const restartProtectionConfig2 = getRestartProtectionConfig(ctx);
    restartProtection3.protectionTriggered = true;
    restartProtection3.triggeredAt = ctx.now?.() ?? __fly_clock_0.now();
    const restartStopMessage2 = getRestartStopMessage(ctx);
    ctx.println("WARNING", "=== 重启保护已启动 ===");
    ctx.println("WARNING", restartStopMessage2);
    ctx.println(
      "WARNING",
      "实例在 " +
        restartProtectionConfig2.timeWindowMinutes +
        " 分钟内达到 " +
        restartProtectionConfig2.maxRestarts +
        " 次重启，可能存在配置问题"
    );
    ctx.println("WARNING", "自动重启功能已被禁用，请检查实例配置后手动启动");
    ctx.println("INFO", "当前总重启次数：" + restartProtection3.totalRestarts);
    ctx.println("WARNING", "=== 请联系管理员处理 ===");
    ctx.config.eventTask.autoRestart = false;
    ctx.storeConfig();
  }
  function recordRestartAttempt(ctx: RestartProtectionContext): void {
    initRestartProtection(ctx);
    const restartProtection4 = ctx.config.eventTask.restartProtection;
    if (getRestartProtectionConfig(ctx).enabled) {
      if (restartProtection4.restartHistory.length >= ctx.maxHistoryEntries) {
        restartProtection4.restartHistory.splice(
          0,
          restartProtection4.restartHistory.length - ctx.maxHistoryEntries + 1
        );
      }
      restartProtection4.restartHistory.push(ctx.now?.() ?? __fly_clock_0.now());
      restartProtection4.totalRestarts = Math.min(Number.MAX_SAFE_INTEGER, restartProtection4.totalRestarts + 1);
      ctx.storeConfig();
    }
  }
  function getRestartProtectionConfig(
    ctx: RestartProtectionContext,
    value39?: RestartProtectionOverrides
  ): RestartProtectionConfig {
    const restartProtectionConfig5 = ctx.globalRestartProtectionConfig || {
      enabled: true,
      timeWindowMinutes: 5,
      maxRestarts: 5,
    };
    const restartProtectionConfig52 =
      value39 && typeof value39 == "object"
        ? {
            ...restartProtectionConfig5,
            ...value39,
          }
        : restartProtectionConfig5;
    let count9 = Number(restartProtectionConfig52.timeWindowMinutes);
    if (!Number.isFinite(count9) || count9 <= 0) {
      count9 = restartProtectionConfig5.timeWindowMinutes || 5;
    }
    let count10 = Number(restartProtectionConfig52.maxRestarts);
    if (!Number.isFinite(count10) || count10 <= 0) {
      count10 = restartProtectionConfig5.maxRestarts || 5;
    }
    const enabled = restartProtectionConfig52.enabled === undefined || Boolean(restartProtectionConfig52.enabled);
    return {
      timeWindowMinutes: Math.min(ctx.maxRestartWindowMinutes, count9),
      maxRestarts: Math.min(ctx.maxHistoryEntries, count10),
      enabled: enabled,
    };
  }
  function resetRestartProtection(
    ctx: RestartProtectionContext,
    value44?: RestartProtectionOverrides,
    value45?: { silent?: boolean }
  ): void {
    initRestartProtection(ctx);
    const restartProtection5 = ctx.config.eventTask.restartProtection;
    const restartProtectionConfig3 = getRestartProtectionConfig(ctx, value44);
    restartProtection5.protectionTriggered = false;
    restartProtection5.triggeredAt = undefined;
    restartProtection5.restartHistory = [];
    restartProtection5.enabled = restartProtectionConfig3.enabled;
    ctx.config.eventTask.autoRestart = true;
    if (!(value45 == null ? undefined : value45.silent)) {
      ctx.println("INFO", "管理员已重置重启保护，自动重启功能已恢复");
    }
    ctx.storeConfig();
  }
  function getRestartProtectionStatus(ctx: RestartProtectionContext, value48?: RestartProtectionOverrides) {
    initRestartProtection(ctx);
    const restartProtection6 = ctx.config.eventTask.restartProtection;
    const restartProtectionConfig4 = getRestartProtectionConfig(ctx, value48);
    const timestamp2 = ctx.now?.() ?? __fly_clock_0.now();
    const value51 = restartProtectionConfig4.timeWindowMinutes * 60 * 1000;
    const restartHistoryFiltered = restartProtection6.restartHistory.filter((item5) => timestamp2 - item5 < value51);
    return {
      enabled: restartProtectionConfig4.enabled,
      totalRestarts: restartProtection6.totalRestarts,
      protectionTriggered: restartProtection6.protectionTriggered,
      triggeredAt: restartProtection6.triggeredAt,
      recentRestarts: restartHistoryFiltered.length,
      timeWindowMinutes: restartProtectionConfig4.timeWindowMinutes,
      maxRestarts: restartProtectionConfig4.maxRestarts,
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 保留既有签名以兼容调用方
  function getRestartStopMessage(ctx: RestartProtectionContext, _value?: unknown): string {
    const restartStopMessage = ctx.restartStopMessage;
    if (restartStopMessage && typeof restartStopMessage == "string") {
      return restartStopMessage;
    } else {
      return "实例在短时间内频繁重启，自动重启保护已启动";
    }
  }

  __fly_exp_0 = initRestartProtection;
  __fly_exp_1 = shouldTriggerRestartProtection;
  __fly_exp_2 = triggerRestartProtection;
  __fly_exp_3 = recordRestartAttempt;
  __fly_exp_4 = getRestartProtectionConfig;
  __fly_exp_5 = resetRestartProtection;
  __fly_exp_6 = getRestartProtectionStatus;
  __fly_exp_7 = getRestartStopMessage;
}
const __fly_api = {
  initRestartProtection: __fly_exp_0,
  shouldTriggerRestartProtection: __fly_exp_1,
  triggerRestartProtection: __fly_exp_2,
  recordRestartAttempt: __fly_exp_3,
  getRestartProtectionConfig: __fly_exp_4,
  resetRestartProtection: __fly_exp_5,
  getRestartProtectionStatus: __fly_exp_6,
  getRestartStopMessage: __fly_exp_7,
};
export default __fly_api;
