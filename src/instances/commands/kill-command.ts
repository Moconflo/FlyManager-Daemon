/**
 * 强制结束实例（KillCommand）（instances 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { InstanceKillTarget } from "@flymanager/contracts/instance-targets";
import type { ClockPort } from "@flymanager/contracts/types";

import __fly_dep_0 from "../../shared/sleep-format-time.js";
import __fly_dep_1 from "../lifecycle/instance-status.js";
import __fly_dep_2 from "../lifecycle/base-command.js";
import __fly_dep_3 from "../../containers/is-expired-container.js";
let __fly_exp_0;
{
  const sleepModule = __fly_dep_0;
  const statusModule = __fly_dep_1;
  const STATUS = statusModule.default;
  const BaseCommand = __fly_dep_2.default;
  const docker = __fly_dep_3;

  async function killDockerIfNeeded(value: InstanceKillTarget): Promise<void> {
    if (value.config.processType === "docker") {
      await docker.killDockerContainersForInstance(value);
    }
  }

  class KillCommand extends BaseCommand {
    clock: ClockPort;
    constructor(clock: ClockPort = __fly_clock_0) {
      super("KillCommand");
      this.clock = clock;
    }

    override async exec(value: InstanceKillTarget): Promise<void> {
      if (value.status() !== STATUS.STATUS_STOP) {
        const remaining = value.startTimestamp + 6000 - this.clock.now();
        if (value.startTimestamp && remaining > 0) {
          await sleepModule.sleep(remaining);
        }
        value.ignoreEventTaskOnce();
        const asyncTask = value.asynchronousTask;
        if (asyncTask && typeof asyncTask.stop === "function") {
          asyncTask.stop(value).catch((err: unknown) => {
            value.println(
              "ERROR",
              "Instance " + value.config.nickname + " asynchronousTask stop failed: " + String(err)
            );
          });
        }
        if (value.process) {
          try {
            await value.process.kill("SIGKILL");
          } catch (err) {
            value.println("ERROR", "Instance " + value.config.nickname + " process kill failed: " + err);
          }
        }
        await killDockerIfNeeded(value);
      } else {
        await killDockerIfNeeded(value);
      }
    }
  }

  __fly_exp_0 = KillCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
