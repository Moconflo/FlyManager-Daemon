import __fly_ext_0 from "../../platform/file-system.js";
/**
 * 创建 Docker 实例进程（instances 模块）。
 */
import type { InstanceDockerStartTarget } from "@flymanager/contracts/instance-targets";
import type { FsExtraModule } from "../../module-shapes.js";

import __fly_dep_0 from "../../platform/i18next-translate.js";
import __fly_dep_1 from "../../containers/docker-process-adapters.js";
import __fly_dep_2 from "../../platform/log4js-max-log.js";
import __fly_dep_3 from "./startup-error-assert.js";

let __fly_exp_0;
{
  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const i18n = __fly_dep_0;
  const instance = __fly_dep_1;
  const logModule = __fly_dep_2;
  const log = logModule;
  const baseModule = __fly_dep_3;
  const InstanceBase = baseModule.default;

  class DockerInstance extends InstanceBase {
    override async createProcess(value: InstanceDockerStartTarget): Promise<void> {
      if (!value.hasCwdPath() || !value.config.ie || !value.config.oe) {
        throw new instance.StartupDockerProcessError(i18n.$t("TXT_CODE_a6424dcc"));
      }
      const targetPath = value.absoluteCwdPath();
      if (!fsExtra.existsSync(targetPath)) {
        fsExtra.mkdirpSync(targetPath);
      }
      const adapter = new instance.DockerProcessAdapter(new instance.SetupDockerContainer(value));
      await adapter.start({
        isTty: value.config.terminalOption.pty,
        w: value.config.terminalOption.ptyWindowCol,
        h: value.config.terminalOption.ptyWindowRow,
      });
      value.started(adapter);
      value.println("INFO", i18n.$t("TXT_CODE_b50ffba8"));
      log.default.info(
        i18n.$t("TXT_CODE_instance.successful", {
          v: value.config.nickname + " " + value.instanceUuid,
        })
      );
    }
  }

  __fly_exp_0 = DockerInstance;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
