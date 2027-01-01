import __fly_ext_0 from "../../platform/file-system.js";
import type fileManagerApi from "./file-manager.js";
import __fly_ext_1 from "os";
/**
 * 文件管理器获取（实例/可写/Windows 磁盘）（files 模块）。
 */
import type { FileOwner } from "@flymanager/contracts/types";
import type { InstanceFileTarget } from "@flymanager/contracts/instance-targets";
import type { GlobalConfigurationInstance } from "../../platform/global-config.js";

/** file-manager 的实际构造器/实例类型（不再维护最小面）。 */
type FileManagerInstance = InstanceType<typeof fileManagerApi.default>;

import type { InstanceTasksInstance } from "../../instances/lifecycle/instance-tasks.js";
import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_4 from "../../platform/i18next-translate.js";
import __fly_dep_6 from "./resolve-owner-apply.js";
import __fly_dep_7 from "./file-manager.js";
import __fly_dep_8 from "../../shared/uuid-global-is.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const asStringArray = __fly_dep_0.asStringArray;
  const AppError = __fly_dep_1.AppError;

  const fsExtra = __fly_ext_0;
  const os = __fly_ext_1;
  const i18n = __fly_dep_4;
  const instanceOwner = __fly_dep_6;
  const fileManagerModule = __fly_dep_7;
  const fileManager = fileManagerModule;

  function requireInstance(uuid: string, instanceTasks: InstanceTasksInstance): InstanceFileTarget {
    const found = instanceTasks.getInstance(uuid);
    if (!found) {
      throw new AppError(
        "WINDOWS_GET_MANAGER_ERROR",
        i18n.$t("TXT_CODE_file_router_service.instanceNotExit", { uuid })
      );
    }
    return found;
  }

  function buildManager(
    event: InstanceFileTarget,
    owner?: FileOwner,
    globalConfigurationArg?: GlobalConfigurationInstance
  ): FileManagerInstance {
    const globalConfiguration = globalConfigurationArg;
    if (!globalConfiguration)
      throw new AppError(
        "SERVICE_NOT_CONFIGURED",
        "[files/manager/windows-get-manager] globalConfiguration is required"
      );
    const manager = new fileManager.default(
      event.absoluteCwdPath(),
      event.config?.fileCode,
      (0, __fly_dep_8.isGlobalInstanceUuid)(event.instanceUuid),
      owner,
      globalConfiguration
    );
    manager.forbiddenDownloadFiles = ((): string[] => {
      const forbidden = globalConfiguration.config.forbiddenDownloadFiles;
      const list = [asStringArray(forbidden?.global)];
      const image = event.config?.docker?.image;
      if (image) {
        list.push(asStringArray(forbidden?.dockerImages?.[image]));
      }
      return Array.from(new Set(list.flat()));
    })();
    return manager;
  }

  __fly_exp_0 = function getFileManager(
    uuid: string,
    instanceTasks: InstanceTasksInstance,
    globalConfiguration?: GlobalConfigurationInstance
  ): FileManagerInstance {
    return buildManager(requireInstance(uuid, instanceTasks), undefined, globalConfiguration);
  };

  __fly_exp_1 = async function getWritableFileManager(
    uuid: string,
    instanceTasks: InstanceTasksInstance,
    globalConfiguration?: GlobalConfigurationInstance
  ): Promise<FileManagerInstance> {
    const instance = requireInstance(uuid, instanceTasks);
    return buildManager(instance, await instanceOwner.resolveInstanceFileOwner(instance), globalConfiguration);
  };

  // 已有实例对象时直接构建可写 FileManager；QuickInstallTask 使用，避免再查全局注册表。
  __fly_exp_3 = async function getWritableFileManagerForInstance(
    instance: InstanceFileTarget,
    globalConfiguration?: GlobalConfigurationInstance
  ): Promise<FileManagerInstance> {
    return buildManager(instance, await instanceOwner.resolveInstanceFileOwner(instance), globalConfiguration);
  };

  let cachedDisks: string[] | undefined;
  __fly_exp_2 = function getWindowsDisks(): string[] {
    if (os.platform() !== "win32") {
      return [];
    }
    if (cachedDisks === undefined) {
      cachedDisks = [];
      for (let code = 65; code <= 90; code += 1) {
        const letter = String.fromCharCode(code);
        try {
          if (fsExtra.existsSync(letter + ":\\")) {
            cachedDisks.push(letter);
          }
        } catch {
          continue;
        }
      }
    }
    return cachedDisks;
  };
}
const __fly_api = {
  getFileManager: __fly_exp_0,
  getWritableFileManager: __fly_exp_1,
  getWindowsDisks: __fly_exp_2,
  getWritableFileManagerForInstance: __fly_exp_3,
};
export default __fly_api;
