/**
 * 通用重启命令（instances 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { InstanceBaseStatic } from "@flymanager/contracts/types";
import type { InstanceRestartTarget } from "@flymanager/contracts/instance-targets";
import type { ClockPort } from "@flymanager/contracts/types";

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/i18next-translate.js";
import __fly_dep_2 from "../lifecycle/instance-isolation.js";
import __fly_dep_3 from "../lifecycle/instance-status.js";
import __fly_dep_4 from "../lifecycle/base-command.js";
import __fly_dep_5 from "./stop-force-kill.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const AppError = __fly_dep_0.AppError;

  const i18n = __fly_dep_1;
  const instance = __fly_dep_2;
  const statusModule = __fly_dep_3;
  function statusDefault(): InstanceBaseStatic {
    return statusModule.default;
  }
  const BaseCommand = __fly_dep_4.default;
  const docker = __fly_dep_5;

  const RESTART_POLL_INTERVAL_MS = 1000;
  const RESTART_WAIT_TIMEOUT_MS =
    docker.STOP_FORCE_KILL_TIMEOUT_MS + docker.STOP_FORCE_KILL_SETTLE_TIMEOUT_MS + RESTART_POLL_INTERVAL_MS;
  const RESTART_START_DELAY_MS = 1000;

  function assertRestartable(value: InstanceRestartTarget, startCount: number): boolean {
    if (startCount !== value.startCount) {
      throw new AppError("RESTART_POLL_INTERVAL_ERROR", i18n.$t("TXT_CODE_restart.error1"));
    }
    const status = value.status();
    if (status !== statusDefault().STATUS_STOPPING && status !== statusDefault().STATUS_STOP) {
      throw new AppError("RESTART_POLL_INTERVAL_ERROR", i18n.$t("TXT_CODE_restart.error2"));
    }
    return status === statusDefault().STATUS_STOP;
  }

  __fly_exp_0 = RESTART_POLL_INTERVAL_MS;
  __fly_exp_1 = RESTART_WAIT_TIMEOUT_MS;
  __fly_exp_2 = RESTART_START_DELAY_MS;

  class RestartCommand extends BaseCommand {
    clock: ClockPort;
    constructor(clock: ClockPort = __fly_clock_0) {
      super("GeneralRestartCommand");
      this.clock = clock;
    }

    override async exec(value: InstanceRestartTarget): Promise<void> {
      try {
        await instance.assertInstanceStartIsolation(value);
        value.ignoreEventTaskOnce();
        value.println("INFO", i18n.$t("TXT_CODE_restart.start"));
        value.setLock(true);
        try {
          await value.execPreset("stop");
        } catch {
          // best-effort: 停止/失败回调异常不阻断重启流程
        }
        this.waitForStopAndStart(value, value.startCount);
      } catch (err) {
        value.setLock(false);
        value.failure(err);
      }
    }

    waitForStopAndStart(value: InstanceRestartTarget, startCount: number): void {
      const deadline = this.clock.now() + RESTART_WAIT_TIMEOUT_MS;
      const fail = (err: unknown): void => {
        const error = err instanceof Error ? err : new Error(String(err));
        value.setLock(false);
        try {
          value.failure(error);
        } catch {
          // best-effort: 停止/失败回调异常不阻断重启流程
        }
      };
      const poll = (): void => {
        const timer = setTimeout(() => {
          void attempt().catch((err) => fail(err));
        }, RESTART_POLL_INTERVAL_MS);
        timer.unref?.();
      };
      const attempt = async (): Promise<void> => {
        try {
          if (!assertRestartable(value, startCount)) {
            if (this.clock.now() >= deadline) {
              throw new AppError(
                "RESTART_POLL_INTERVAL_ERROR",
                "Restart timed out while waiting for the instance to stop"
              );
            }
            poll();
            return;
          }
          value.println("INFO", i18n.$t("TXT_CODE_restart.restarting"));
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, RESTART_START_DELAY_MS);
            timer.unref?.();
          });
          if (!assertRestartable(value, startCount)) {
            if (this.clock.now() >= deadline) {
              throw new AppError(
                "RESTART_POLL_INTERVAL_ERROR",
                "Restart timed out while waiting for the instance to stop"
              );
            }
            poll();
            return;
          }
          value.setLock(false);
          await value.execPreset("start");
        } catch (err) {
          fail(err);
        }
      };
      poll();
    }
  }

  __fly_exp_3 = RestartCommand;
}
const __fly_api = {
  RESTART_POLL_INTERVAL_MS: __fly_exp_0,
  RESTART_WAIT_TIMEOUT_MS: __fly_exp_1,
  RESTART_START_DELAY_MS: __fly_exp_2,
  default: __fly_exp_3,
};
export default __fly_api;
