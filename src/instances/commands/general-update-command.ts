/**
 * 通用更新命令（instances 模块）。
 */
import type { InstanceAsyncTaskStopTarget, InstanceRuntime } from "@flymanager/contracts/types";
import type { InstanceGeneralUpdateTarget } from "@flymanager/contracts/instance-targets";

import __fly_dep_0 from "../../platform/i18next-translate.js";
import __fly_dep_1 from "./update-action.js";
import __fly_dep_2 from "../../platform/log4js-max-log.js";
import __fly_dep_3 from "../lifecycle/instance-status.js";
import __fly_dep_4 from "../lifecycle/base-command.js";
let __fly_exp_0;
{
  const i18n = __fly_dep_0;
  const instance = __fly_dep_1;
  const log = __fly_dep_2;
  const statusModule = __fly_dep_3;
  const STATUS = statusModule.default;
  const BaseCommand = __fly_dep_4.default;

  function println(value: Pick<InstanceRuntime, "println">, key: string, options?: Record<string, unknown>): void {
    value.println(i18n.$t("TXT_CODE_general_update.update"), i18n.$t(key, options));
  }

  class GeneralUpdateCommand extends BaseCommand {
    updateTask: { start(): Promise<unknown>; wait(): Promise<unknown>; stop(): Promise<unknown> } | undefined;

    constructor() {
      super("GeneralUpdateCommand");
    }

    stopped(value: InstanceGeneralUpdateTarget): void {
      value.setLock(false);
      value.asynchronousTask = undefined;
      value.status(STATUS.STATUS_STOP);
    }

    override async exec(value: InstanceGeneralUpdateTarget): Promise<void> {
      if (value.status() !== STATUS.STATUS_STOP && value.status() !== STATUS.STATUS_BUSY) {
        return value.failure(new Error(i18n.$t("TXT_CODE_general_update.statusErr_notStop")));
      }
      if (value.asynchronousTask) {
        return value.failure(new Error(i18n.$t("TXT_CODE_general_update.statusErr_otherProgress")));
      }
      try {
        value.setLock(true);
        value.asynchronousTask = this;
        value.status(STATUS.STATUS_BUSY);
        this.updateTask = new instance.InstanceUpdateAction(value);
        await this.updateTask?.start();
        await this.updateTask?.wait();
      } catch (err) {
        println(value, "TXT_CODE_general_update.error", { err });
      } finally {
        this.stopped(value);
      }
    }

    override async stop(value: InstanceAsyncTaskStopTarget): Promise<void> {
      value.asynchronousTask = undefined;
      log.default.info(
        i18n.$t("TXT_CODE_general_update.terminateUpdate", {
          instanceUuid: value.instanceUuid,
        })
      );
      println(value, "TXT_CODE_general_update.terminateUpdate", {
        instanceUuid: value.instanceUuid,
      });
      println(value, "TXT_CODE_general_update.killProcess");
      await this.updateTask?.stop();
      this.updateTask = undefined;
    }
  }

  __fly_exp_0 = GeneralUpdateCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
