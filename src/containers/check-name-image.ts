import __fly_ext_0 from "i18next";
/**
 * 镜像名校验/检查与镜像拉取命令（containers 模块）。
 */
import type { InstanceAsyncTaskStopTarget } from "@flymanager/contracts/types";
import type { InstanceImagePullTarget } from "@flymanager/contracts/instance-targets";

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "./max-builder-progress.js";
import __fly_dep_2 from "../shared/sleep-format-time.js";
import __fly_dep_3 from "../instances/lifecycle/base-command.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const errorMessageModule = __fly_dep_0;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  const i18next = __fly_ext_0 as unknown as { t(key: string, options?: Record<string, unknown>): string };
  const docker = __fly_dep_1;
  const sleepModule = __fly_dep_2;
  const BaseCommand = __fly_dep_3.default;

  function checkDockerName(name: string): boolean {
    return /^[\x00-\x7F]+$/.test(name);
  }

  async function checkImage(name: string): Promise<boolean> {
    try {
      if (!checkDockerName(name)) {
        throw new AppError("CHECK_NAME_IMAGE_ERROR", i18next.t("TXT_CODE_99c6d1f1"));
      }
      const image = new docker.DefaultDocker().getImage(name);
      return (await image.inspect()).Size > 0;
    } catch {
      return false;
    }
  }

  __fly_exp_0 = checkDockerName;
  __fly_exp_1 = checkImage;

  class DockerPullCommand extends BaseCommand {
    imageOverride: string | undefined;
    stopFlag = false;

    constructor(imageOverride?: string) {
      super("DockerPullCommand");
      this.imageOverride = imageOverride;
    }

    stopped(value: Pick<InstanceImagePullTarget, "asynchronousTask">): void {
      this.stopFlag = true;
      value.asynchronousTask = undefined;
    }

    async awaitImageDone(value: InstanceImagePullTarget, image: string): Promise<boolean> {
      let attempts = 0;
      while (true) {
        attempts += 1;
        value.println("CONTAINER", i18next.t("TXT_CODE_977cb449"));
        if (await checkImage(image)) {
          return true;
        }
        if (attempts >= 600) {
          throw new AppError("CHECK_NAME_IMAGE_ERROR", i18next.t("TXT_CODE_4cc91afe"));
        }
        if (this.stopFlag) {
          throw new AppError("CHECK_NAME_IMAGE_ERROR", i18next.t("TXT_CODE_361a79c6"));
        }
        await sleepModule.sleep(3000);
      }
    }

    override async exec(value: InstanceImagePullTarget): Promise<void> {
      const image = this.imageOverride?.trim() || value.config.docker.image;
      if (!image) {
        throw new AppError("CHECK_NAME_IMAGE_ERROR", i18next.t("TXT_CODE_17be5f70"));
      }
      const startCount = value.startCount;
      if (await checkImage(image)) {
        return;
      }
      try {
        const defaultDocker = new docker.DefaultDocker();
        value.println("CONTAINER", i18next.t("TXT_CODE_2fa46b8c") + image);
        value.asynchronousTask = this;
        await defaultDocker.pull(image, {});
        await this.awaitImageDone(value, image);
        if (startCount !== value.startCount) {
          return;
        }
        value.println("CONTAINER", i18next.t("TXT_CODE_c68b0bef"));
      } catch (err) {
        if (startCount !== value.startCount) {
          return;
        }
        const detail = errorMessage(err);
        throw new AppError("CHECK_NAME_IMAGE_ERROR", [i18next.t("TXT_CODE_db37b7f9"), detail].join("\n"));
      } finally {
        this.stopped(value);
      }
    }

    override async stop(value: InstanceAsyncTaskStopTarget): Promise<void> {
      this.stopped(value);
    }
  }

  __fly_exp_2 = DockerPullCommand;
}
const __fly_api = {
  checkDockerName: __fly_exp_0,
  checkImage: __fly_exp_1,
  default: __fly_exp_2,
};
export default __fly_api;
