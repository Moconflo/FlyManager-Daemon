import __fly_ext_0 from "../../platform/file-system.js";
import __fly_ext_1 from "path";
/**
 * 通用安装命令（instances 模块）。
 */
import type { InstanceAsyncTaskStopTarget, InstanceBaseStatic } from "@flymanager/contracts/types";
import type { InstanceInstallTarget, InstanceQuickInstallTarget } from "@flymanager/contracts/instance-targets";
import type { FsExtraModule } from "../../module-shapes.js";

import __fly_dep_0 from "../../shared/app-error.js";
import __fly_dep_1 from "../../platform/i18next-translate.js";
import __fly_dep_2 from "../lifecycle/instance-isolation.js";
import __fly_dep_3 from "../../security/url-dns.js";
import __fly_dep_4 from "../lifecycle/instance-status.js";
import __fly_dep_5 from "../lifecycle/base-command.js";
import __fly_dep_6 from "../../shared/safe-remove.js";

/** 面板下发的通用安装参数。 */
export interface InstallParams {
  /** 安装/下载源链接。 */
  targetLink?: string;
  /** 安装向导附加配置（透传给 QuickInstallTask）。 */
  setupInfo?: unknown;
  [key: string]: unknown;
}

/** `scheduling/max-quick-install` 的快速安装任务。 */
export interface QuickInstallTaskHandle {
  start(): Promise<unknown>;
  wait(): Promise<unknown>;
  stop(): Promise<void>;
}

/** 快速安装任务构造器（由调用方通过 setQuickInstallTaskCtor 注入）。 */
export type QuickInstallTaskCtor = new (
  nickname: string,
  targetLink: string | undefined,
  setupInfo: unknown,
  value: InstanceQuickInstallTarget
) => QuickInstallTaskHandle;

let __fly_exp_0;
let __fly_exp_1;
{
  const AppError = __fly_dep_0.AppError;

  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const path = __fly_ext_1;
  const i18n = __fly_dep_1;
  let QuickInstallTaskCtor: QuickInstallTaskCtor | null = null;
  const instance = __fly_dep_2;
  const network = __fly_dep_3;
  const statusModule = __fly_dep_4;
  function statusDefault(): InstanceBaseStatic {
    return statusModule.default;
  }
  const BaseCommand = __fly_dep_5.default;
  const safeRemove = __fly_dep_6;

  class InstallCommand extends BaseCommand {
    installTask: QuickInstallTaskHandle | undefined;

    constructor() {
      super("GeneralInstallCommand");
    }

    restoreStoppedState(value: InstanceAsyncTaskStopTarget): void {
      value.asynchronousTask = undefined;
      value.setLock(false);
      value.status(statusDefault().STATUS_STOP);
    }

    failInstall(value: InstanceInstallTarget, err: Error): never {
      // InstanceInstallTarget.failure 声明为 never；通过 unknown 返回的包装保留“替身不抛错时也终止流程”的防御。
      const reportFailure: (failure: Error) => unknown = (failure) => value.failure(failure);
      reportFailure(err);
      throw err;
    }

    ensureInstallSlot(value: InstanceInstallTarget): void {
      if (value.status() !== statusDefault().STATUS_STOP) {
        this.failInstall(value, new Error(i18n.$t("TXT_CODE_general_update.statusErr_notStop")));
      }
      if (value.asynchronousTask) {
        this.failInstall(value, new Error(i18n.$t("TXT_CODE_general_update.statusErr_otherProgress")));
      }
    }

    assertInstallParams(value: InstallParams): InstallParams {
      if (!value) {
        throw new AppError("INSTALL_COMMAND_ERROR", "GeneralInstallCommand: No params");
      }
      return value;
    }

    async validateInstallSource(value: InstanceInstallTarget, params: InstallParams): Promise<void> {
      if (params.targetLink && !(await network.checkSafeUrl(params.targetLink))) {
        this.failInstall(value, new Error(i18n.$t("TXT_CODE_3fe1b194")));
      }
    }

    markInstallRunning(value: InstanceInstallTarget): void {
      value.setLock(true);
      value.status(statusDefault().STATUS_BUSY);
    }

    async assertInstallIsolation(value: InstanceInstallTarget): Promise<void> {
      if (value.instanceUuid === "global0001") {
        throw new AppError("INSTALL_COMMAND_ERROR", "Global instance installation is disabled");
      }
      await instance.assertInstanceStartIsolation(value);
    }

    sameWorkspacePath(first: string, second: string): boolean {
      const normalize = (value: string): string => {
        const resolved = path.normalize(path.resolve(value));
        return process.platform === "win32" ? resolved.toLowerCase() : resolved;
      };
      return normalize(first) === normalize(second);
    }

    async prepareWorkspace(value: InstanceInstallTarget): Promise<void> {
      value.println(i18n.$t("TXT_CODE_1704ea49"), i18n.$t("TXT_CODE_cbc235ad"));
      if (!value.hasCwdPath()) {
        throw new AppError("INSTALL_COMMAND_ERROR", "Instance workspace does not exist");
      }
      const targetPath = value.absoluteCwdPath();
      const stat = await fsExtra.lstat(targetPath);
      if (!stat.isDirectory() || stat.isSymbolicLink()) {
        throw new AppError("INSTALL_COMMAND_ERROR", "Instance installation requires a real workspace directory");
      }
      const realPath = await fsExtra.realpath(targetPath);
      if (!this.sameWorkspacePath(targetPath, realPath)) {
        throw new AppError("INSTALL_COMMAND_ERROR", "Instance installation refuses a symlinked workspace path");
      }
      const entries = await fsExtra.readdir(realPath);
      for (const entry of entries) {
        if (path.basename(entry) !== entry) {
          throw new AppError("INSTALL_COMMAND_ERROR", "Instance installation encountered an invalid workspace entry");
        }
        await safeRemove.safeRemove(path.join(realPath, entry));
      }
      await this.assertInstallIsolation(value);
    }

    openInstallTask(value: InstanceInstallTarget, params: InstallParams): QuickInstallTaskHandle {
      if (!QuickInstallTaskCtor) throw new AppError("INSTALL_COMMAND_ERROR", "Quick install task is not configured");
      return new QuickInstallTaskCtor(value.config.nickname, params.targetLink, params.setupInfo, value);
    }

    async runInstallTask(value: InstanceInstallTarget, params: InstallParams): Promise<void> {
      value.println(i18n.$t("TXT_CODE_1704ea49"), i18n.$t("TXT_CODE_906c5d6a"));
      const installTask = this.openInstallTask(value, params);
      this.installTask = installTask;
      value.asynchronousTask = this;
      value.println(i18n.$t("TXT_CODE_1704ea49"), i18n.$t("TXT_CODE_b9ca022b"));
      await installTask.start();
      await installTask.wait();
    }

    printInstallError(value: InstanceInstallTarget, err: unknown): void {
      value.println(i18n.$t("TXT_CODE_general_update.update"), i18n.$t("TXT_CODE_general_update.error", { err }));
    }

    override async exec(value: InstanceInstallTarget, params: InstallParams): Promise<unknown> {
      this.ensureInstallSlot(value);
      const installParams = this.assertInstallParams(params);
      await this.validateInstallSource(value, installParams);
      try {
        await this.assertInstallIsolation(value);
        this.markInstallRunning(value);
        await this.prepareWorkspace(value);
        await this.runInstallTask(value, installParams);
      } catch (err) {
        this.printInstallError(value, err);
      } finally {
        this.restoreStoppedState(value);
      }
      return undefined;
    }

    override async stop(value: InstanceAsyncTaskStopTarget): Promise<void> {
      value.println(i18n.$t("TXT_CODE_general_update.update"), i18n.$t("TXT_CODE_general_update.killProcess"));
      this.restoreStoppedState(value);
      await this.installTask?.stop();
      this.installTask = undefined;
    }
  }

  __fly_exp_0 = InstallCommand;
  __fly_exp_1 = (ctor: QuickInstallTaskCtor): void => {
    QuickInstallTaskCtor = ctor;
  };
}
const __fly_api = {
  default: __fly_exp_0,
  setQuickInstallTaskCtor: __fly_exp_1,
};
export default __fly_api;
