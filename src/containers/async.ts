/**
 * 容器接管/恢复计划执行（containers 模块）。
 */

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "./max-builder-progress.js";
import __fly_dep_2 from "./takeover.js";
import __fly_dep_3 from "./is-expired-container.js";
import __fly_dep_4 from "../platform/log4js-max-log.js";
let __fly_exp_0;
{
  const errorMessageModule = __fly_dep_0;
  const errorMessage = errorMessageModule.errorMessage;
  const docker = __fly_dep_1;
  const docker2Module = __fly_dep_2;
  const docker2 = docker2Module;
  const docker3 = __fly_dep_3;
  const logModule = __fly_dep_4;
  const log = logModule;

  type RecoveryInstance = Parameters<typeof docker3.buildDockerContainerRecoveryPlan>[0][number];

  __fly_exp_0 = async function recoverDockerContainers(
    getInstances: () => (RecoveryInstance & { forceExec(command: unknown): Promise<unknown> })[]
  ): Promise<Set<string>> {
    const defaultDocker = new docker.DefaultDocker();
    const containers = await defaultDocker.listContainers();
    const plan = docker3.buildDockerContainerRecoveryPlan(getInstances(), containers);
    const uuids = new Set<string>(plan.map((item) => item.instance.instanceUuid));
    for (const item of plan) {
      const { instance, container } = item;
      try {
        if (item.action === "kill") {
          await docker3.killDockerContainerInfo(defaultDocker, container);
        } else {
          await instance.forceExec(new docker2.default(container));
        }
      } catch (err) {
        log.default.error(
          "[Security] Refused or failed Docker takeover for " +
            instance.instanceUuid +
            ": " +
            String(errorMessage(err) || err)
        );
      }
    }
    return uuids;
  };
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
