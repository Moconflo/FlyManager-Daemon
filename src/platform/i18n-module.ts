import __fly_ext_0 from "i18next";
/**
 * 实例配置迁移检测（platform 模块）。
 */

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "./subsystem-new.js";
import __fly_dep_2 from "./log4js-max-log.js";

let __fly_exp_0;
{
  const parseJsonRecord = __fly_dep_0.parseJsonRecord;

  interface StorageModule {
    default?: {
      writeFile(path: string, content: string): void;
      readDir(path: string): string[];
      readFile(path: string): string;
    };
  }
  interface LoggerModule {
    default?: { info(...args: unknown[]): void; error(...args: unknown[]): void };
  }
  const storageModule = __fly_dep_1;
  const storage = storageModule as {
    default: NonNullable<StorageModule["default"]>;
  };
  const logModule = __fly_dep_2;
  const log = logModule as {
    default: NonNullable<LoggerModule["default"]>;
  };
  const i18next = __fly_ext_0 as unknown as { t(key: string): string };

  function migrateConfigIfNeeded(
    filePath: string,
    parsed: Record<string, unknown>,
    changed: (value: Record<string, unknown>) => boolean
  ): void {
    if (changed(parsed)) {
      log.default.info(i18next.t("TXT_CODE_6b2a9cab"), filePath);
      storage.default.writeFile(filePath, JSON.stringify(parsed, null, 4));
    }
  }

  function normalizeChangedInstanceConfig(config: Record<string, unknown>): boolean {
    const endTime = config.endTime;
    if (Number.isNaN(config.passWordType)) {
      config.passWordType = 0;
    }
    if (typeof config.endTime === "string") {
      config.endTime = new Date(config.endTime).getTime();
    }
    return endTime !== config.endTime;
  }

  __fly_exp_0 = Object.freeze({
    detectConfig: function detectConfig(): void {
      for (const item of storage.default.readDir("InstanceConfig")) {
        try {
          const parsed = parseJsonRecord(storage.default.readFile(item));
          migrateConfigIfNeeded(item, parsed, normalizeChangedInstanceConfig);
        } catch (err) {
          log.default.error(i18next.t("TXT_CODE_fb75aba9"), err);
        }
      }
    },
  });
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
