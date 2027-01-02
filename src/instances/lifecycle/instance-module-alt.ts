/**
 * 实例到期检查定时器（instances 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { InstanceExpirationTarget } from "@flymanager/contracts/instance-targets";
import type { ClockPort } from "@flymanager/contracts/types";

import __fly_dep_0 from "../../shared/app-error.js";
let __fly_exp_0;
{
  const errorMessageModule = __fly_dep_0;
  const errorMessage = errorMessageModule.errorMessage;

  __fly_exp_0 = class InstanceExpirationTimer {
    clock: ClockPort;
    status = 0;
    name = "TimeCheck";
    task: ReturnType<typeof setTimeout> | null = null;
    fallbackTask: ReturnType<typeof setInterval> | null = null;
    active = false;
    generation = 0;
    expiringGeneration: number | null = null;
    completedGeneration: number | null = null;

    constructor(clock: ClockPort = __fly_clock_0) {
      this.clock = clock;
    }

    async start(value: InstanceExpirationTarget): Promise<void> {
      const generation = ++this.generation;
      this.active = true;
      this.completedGeneration = null;
      this.clearTimers();
      this.scheduleNextCheck(value, undefined, generation);
      this.fallbackTask = setInterval(() => {
        void this.checkExpiration(value, generation);
      }, 60000);
      this.fallbackTask.unref?.();
    }

    async stop(_value: InstanceExpirationTarget): Promise<void> {
      this.active = false;
      this.generation += 1;
      this.completedGeneration = null;
      this.clearTimers();
    }

    clearTimers(): void {
      if (this.task) {
        clearTimeout(this.task);
      }
      if (this.fallbackTask) {
        clearInterval(this.fallbackTask);
      }
      this.task = null;
      this.fallbackTask = null;
    }

    scheduleNextCheck(value: InstanceExpirationTarget, delay?: number, generation: number = this.generation): void {
      if (!this.active || generation !== this.generation) {
        return;
      }
      if (this.task) {
        clearTimeout(this.task);
      }
      const endTime = Number(value.config.endTime || 0);
      if (!endTime && delay == null) {
        this.task = null;
        return;
      }
      const wait = delay ?? Math.max(0, Math.min(endTime - this.clock.now(), 2147483647));
      const timer = setTimeout(() => {
        if (this.task === timer) {
          this.task = null;
        }
        void this.checkExpiration(value, generation);
      }, wait);
      timer.unref?.();
      this.task = timer;
    }

    async checkExpiration(value: InstanceExpirationTarget, expiringGeneration: number): Promise<void> {
      if (
        !this.active ||
        expiringGeneration !== this.generation ||
        this.expiringGeneration === expiringGeneration ||
        this.completedGeneration === expiringGeneration
      ) {
        return;
      }
      const endTime = Number(value.config.endTime || 0);
      if (!endTime) {
        this.scheduleNextCheck(value, undefined, expiringGeneration);
        return;
      }
      if (endTime > this.clock.now()) {
        this.scheduleNextCheck(value, undefined, expiringGeneration);
        return;
      }
      this.expiringGeneration = expiringGeneration;
      if (this.task) {
        clearTimeout(this.task);
      }
      this.task = null;
      try {
        value.println(
          "INFO",
          value.config.processType === "docker"
            ? "实例已到期，正在执行 docker kill 强制终止容器。"
            : "实例已到期，正在强制终止进程。"
        );
        await value.execPreset("kill");
        if (this.active && expiringGeneration === this.generation) {
          this.completedGeneration = expiringGeneration;
        }
      } catch (err) {
        if (this.active && expiringGeneration === this.generation) {
          value.println("ERROR", "实例到期强制终止失败，将在 1 分钟后重试：" + String(errorMessage(err) || err));
          this.scheduleNextCheck(value, 60000, expiringGeneration);
        }
      } finally {
        if (this.expiringGeneration === expiringGeneration) {
          this.expiringGeneration = null;
        }
      }
    }
  };
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
