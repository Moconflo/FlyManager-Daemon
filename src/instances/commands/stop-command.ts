/**
 * 停止命令（含强杀兜底）（instances 模块）。
 */
import type { InstanceBaseStatic } from "@flymanager/contracts/types";

/** 停止命令看到的实例对象。 */
interface StopContext {
  startCount: number;
  config: { stopCommand: string };
  process?: unknown;
  status(value?: number): number;
  println(level: string, message: string): void;
  print(text: string): void;
  failure(err: Error): unknown;
  ignoreEventTaskOnce(): void;
  execPreset(action: string, value?: unknown): Promise<unknown>;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../platform/i18next-translate.js";
import __fly_dep_2 from "../lifecycle/instance-status.js";
import __fly_dep_3 from "../lifecycle/base-command.js";
import __fly_dep_4 from "./stop-force-kill.js";
let __fly_exp_0;
{
  const i18n = __fly_dep_1;
  const statusModule = __fly_dep_2;
  function statusDefault(): InstanceBaseStatic {
    return statusModule.default;
  }
  const BaseCommand = __fly_dep_3.default;
  const docker = __fly_dep_4;

  function stillStopping(ctx: StopContext, startCount: number): boolean {
    return ctx.status() === statusDefault().STATUS_STOPPING && ctx.startCount === startCount;
  }

  function forceKillUnconfirmed(ctx: StopContext, startCount: number): void {
    if (stillStopping(ctx, startCount)) {
      ctx.println("ERROR", i18n.$t("TXT_CODE_general_stop.forceKillUnconfirmed"));
      ctx.status(statusDefault().STATUS_RUNNING);
    }
  }

  class StopCommand extends BaseCommand {
    constructor() {
      super("StopCommand");
    }

    override async exec(ctx: StopContext): Promise<unknown> {
      const stopCommand = ctx.config.stopCommand;
      if (ctx.status() === statusDefault().STATUS_STOP || !ctx.process) {
        return ctx.failure(new Error(i18n.$t("TXT_CODE_general_stop.notRunning")));
      }
      ctx.status(statusDefault().STATUS_STOPPING);
      ctx.ignoreEventTaskOnce();
      const timer = setTimeout(() => {
        void (async () => {
          if (!stillStopping(ctx, ctx.startCount)) {
            return;
          }
          ctx.println("ERROR", i18n.$t("TXT_CODE_general_stop.forceKill"));
          try {
            await ctx.execPreset("kill");
          } catch {
            forceKillUnconfirmed(ctx, ctx.startCount);
            return;
          }
          const settle = setTimeout(
            () => forceKillUnconfirmed(ctx, ctx.startCount),
            docker.STOP_FORCE_KILL_SETTLE_TIMEOUT_MS
          );
          settle.unref?.();
        })();
      }, docker.resolveStopForceKillTimeoutMs(ctx.config));
      timer.unref?.();
      for (const line of String(stopCommand).split("\n")) {
        await ctx.execPreset("command", line);
      }
      ctx.print("\n");
      ctx.println("INFO", i18n.$t("TXT_CODE_pty_stop.execCmd", { stopCommand: "\n" + stopCommand }));
      return ctx;
    }
  }

  __fly_exp_0 = StopCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
for (const key of [
  "DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS",
  "resolveStopForceKillTimeoutMs",
  "STOP_FORCE_KILL_SETTLE_TIMEOUT_MS",
  "STOP_FORCE_KILL_TIMEOUT_MS",
]) {
  Object.defineProperty(__fly_api, key, {
    enumerable: true,
    get: () => __fly_dep_0.asRecord(__fly_dep_4)[key],
  });
}
export default __fly_api;
