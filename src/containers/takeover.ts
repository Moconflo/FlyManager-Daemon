/**
 * 接管已有容器启动实例（containers 模块）。
 */
import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { InstanceBaseStatic } from "@flymanager/contracts/types";
import type { InstanceDockerTakeoverTarget } from "@flymanager/contracts/instance-targets";
import type { ClockPort } from "@flymanager/contracts/types";

/** 接管容器 inspect 信息中本模块用到的字段。 */
interface DockerContainerInfo {
  Id: string;
  State?: string;
}

import __fly_dep_0 from "../platform/i18next-translate.js";
import __fly_dep_1 from "../instances/lifecycle/instance-status.js";
import __fly_dep_2 from "../platform/log4js-max-log.js";
import __fly_dep_3 from "./docker-process-adapters.js";
import __fly_dep_4 from "../instances/lifecycle/startup-error-assert.js";
import __fly_dep_5 from "./max-builder-progress.js";
let __fly_exp_0;
{
  const i18n = __fly_dep_0;
  const statusModule = __fly_dep_1;
  function statusDefault(): InstanceBaseStatic {
    return statusModule.default;
  }
  const logModule = __fly_dep_2;
  const log = logModule;
  const instance2 = __fly_dep_3;
  const baseModule = __fly_dep_4;
  const Base = baseModule.default;
  const docker = __fly_dep_5;

  class DockerTakeover extends Base {
    containerInfo: DockerContainerInfo;
    override clock: ClockPort;

    constructor(containerInfo: DockerContainerInfo, clock: ClockPort = __fly_clock_0) {
      super(undefined);
      this.containerInfo = containerInfo;
      this.clock = clock;
    }

    override async exec(ctx: InstanceDockerTakeoverTarget): Promise<void> {
      if (ctx.status() !== statusDefault().STATUS_STOP) {
        return;
      }
      try {
        await baseModule.assertInstanceStartupAllowed(ctx, this.clock.now());
        ctx.setLock(true);
        ctx.status(statusDefault().STATUS_STARTING);
        await this.createProcess(ctx);
      } catch (err) {
        ctx.releaseResources();
        ctx.status(statusDefault().STATUS_STOP);
        ctx.failure(err);
      } finally {
        ctx.setLock(false);
      }
    }

    override createProcess = async (value: InstanceDockerTakeoverTarget): Promise<void> => {
      let adapter: unknown;
      try {
        adapter = await (async (ctx: InstanceDockerTakeoverTarget, containerInfo: DockerContainerInfo) => {
          const dockerProcessAdapter = new instance2.DockerProcessAdapter(new instance2.SetupDockerContainer(ctx));
          const container = new docker.DefaultDocker().getContainer(containerInfo.Id);
          if (containerInfo.State === "paused") {
            await container.unpause();
          }
          await dockerProcessAdapter.start(
            {
              isTty: ctx.config.terminalOption.pty,
              w: ctx.config.terminalOption.ptyWindowCol,
              h: ctx.config.terminalOption.ptyWindowRow,
            },
            container
          );
          return dockerProcessAdapter;
        })(value, this.containerInfo);
      } catch (error) {
        log.default.error("Docker takeover failed", {
          error,
          instanceUuid: value.instanceUuid,
          containerId: this.containerInfo.Id,
        });
        throw new instance2.StartupDockerProcessError(i18n.$t("TXT_CODE_786c22bd"));
      }
      value.started(adapter);
      log.default.info(
        i18n.$t("TXT_CODE_instance.successful", {
          v: value.config.nickname + " " + value.instanceUuid,
        })
      );
    };
  }

  __fly_exp_0 = DockerTakeover;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
