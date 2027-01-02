/**
 * 实例启动隔离与启动流程（instances 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { ClockPort } from "@flymanager/contracts/types";
import type { InstanceBaseStatic } from "@flymanager/contracts/types";
import type { InstanceStartCommandTarget, InstanceStartupPolicyTarget } from "@flymanager/contracts/instance-targets";

class StartupError extends Error {
  constructor(message: unknown) {
    super(String(message));
  }
}

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/i18next-translate.js";
import __fly_dep_2 from "./instance-isolation.js";
import __fly_dep_3 from "./instance-status.js";
import __fly_dep_4 from "./base-command.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  const i18n = __fly_dep_1;
  const instance = __fly_dep_2;
  const statusModule = __fly_dep_3;
  function statusDefault(): InstanceBaseStatic {
    return statusModule.default;
  }
  const BaseCommand = __fly_dep_4.default;

  async function assertInstanceStartupAllowed(
    value: InstanceStartupPolicyTarget,
    now: number = __fly_clock_0.now()
  ): Promise<void> {
    if (value.config.polarisReviewHold) {
      throw new StartupError("Polaris plugin review is required before this instance can run");
    }
    if (value.config.commercePaymentHold) {
      throw new StartupError(
        [
          "Instance is held by commerce payment policy:",
          value.config.commercePaymentHoldReason || "Payment qualification is pending review",
          "Held at:",
          value.config.commercePaymentHoldAt || "unknown",
        ].join(" ")
      );
    }
    if (value.config.isSuspended) {
      throw new StartupError(
        [
          "Instance has been suspended:",
          value.config.suspendReason || "No reason provided",
          "Suspended at:",
          value.config.suspendedAt || "unknown",
        ].join(" ")
      );
    }
    const endTime = value.config.endTime;
    if (endTime && endTime <= now) {
      throw new AppError("STARTUP_ERROR_ASSERT_ERROR", i18n.$t("TXT_CODE_start.instanceMaturity"));
    }
    await instance.assertInstanceStartIsolation(value);
  }

  __fly_exp_0 = StartupError;
  __fly_exp_1 = assertInstanceStartupAllowed;

  class StartCommand extends BaseCommand {
    clock: ClockPort;

    constructor(clock: ClockPort = __fly_clock_0) {
      super("StartCommand");
      this.clock = clock;
    }

    async waitBeforeCreateProcess(): Promise<void> {
      return new Promise<void>((resolve) => {
        setTimeout(resolve, 2000);
      });
    }

    /**
     * 基类默认实现：由子类以 override 方法覆盖。
     * 保留原“基类未提供 createProcess 时抛 TypeError”的运行时行为。
     */
    async createProcess(_value: InstanceStartCommandTarget): Promise<void> {
      throw new TypeError("this.createProcess is not a function");
    }

    override async exec(value: InstanceStartCommandTarget): Promise<void> {
      if (!this.canStart(value)) {
        return value.failure(new StartupError(i18n.$t("TXT_CODE_start.instanceNotDown")));
      }
      try {
        this.prepareStartupState(value);
        await this.assertStartIsAllowed(value);
        value.println("INFO", i18n.$t("TXT_CODE_start.startInstance"));
        await this.waitBeforeCreateProcess();
        // createProcess 由调用方/子类提供，基类声明为可选；缺失时保持既有 TypeError 行为。
        if (typeof this.createProcess !== "function") {
          throw new TypeError("this.createProcess is not a function");
        }
        return await this.createProcess(value);
      } catch (err) {
        this.abortStartup(value, err);
      } finally {
        value.setLock(false);
      }
    }

    canStart(value: InstanceStartCommandTarget): boolean {
      return value.status() === statusDefault().STATUS_STOP;
    }

    prepareStartupState(value: InstanceStartCommandTarget): void {
      value.setLock(true);
      value.status(statusDefault().STATUS_STARTING);
      value.startCount += 1;
      value.startTimestamp = this.clock.now();
    }

    async assertStartIsAllowed(value: InstanceStartCommandTarget): Promise<void> {
      await assertInstanceStartupAllowed(value, value.startTimestamp);
    }

    abortStartup(value: InstanceStartCommandTarget, err: unknown): void {
      void value.execPreset("kill");
      value.releaseResources();
      value.status(statusDefault().STATUS_STOP);
      value.failure(err);
    }
  }

  __fly_exp_2 = StartCommand;
}
const __fly_api = {
  StartupError: __fly_exp_0,
  assertInstanceStartupAllowed: __fly_exp_1,
  default: __fly_exp_2,
};
export default __fly_api;
