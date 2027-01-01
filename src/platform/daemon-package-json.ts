import __fly_ext_0 from "./file-system.js";
import * as __fly_ext_1 from "zod";
/**
 * daemon 版本管理（读取 package.json）（platform 模块）。
 */

const PACKAGE_JSON = "package.json";

import __fly_dep_1 from "./i18next-translate.js";
import __fly_dep_2 from "../shared/map-set-get.js";
import __fly_dep_3 from "../shared/handle-read-bounded.js";
import __fly_dep_4 from "./log4js-max-log.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const i18n = __fly_dep_1;
  interface FsExtraModule {
    existsSync(target: string): boolean;
  }
  const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
  const utils = __fly_dep_2;
  const boundedFile = __fly_dep_3;
  const logModule = __fly_dep_4;
  const log = logModule;
  interface ZodStringLike {
    min(value: number): ZodStringLike;
  }
  interface ZodManifestLike {
    passthrough(): ZodManifestLike;
    safeParse(input: unknown): { success: boolean; data?: { version: string } };
  }
  const zod = __fly_ext_1 as unknown as {
    z: {
      string(): ZodStringLike;
      object(shape: { version: ZodStringLike }): ZodManifestLike;
    };
  };
  const manifestSchema = zod.z.object({ version: zod.z.string().min(1) }).passthrough();

  __fly_exp_0 = function initVersionManager(): void {
    try {
      utils.default.set("version", "Unknown");
      let version: unknown;
      if (fsExtra.existsSync(PACKAGE_JSON)) {
        const manifest = manifestSchema.safeParse(
          JSON.parse(
            boundedFile
              .readBoundedRegularFileSync(PACKAGE_JSON, 1048576, "Daemon runtime package manifest")
              .toString("utf8")
          )
        );
        version = manifest.success && manifest.data ? manifest.data.version : undefined;
      }
      if (version) {
        utils.default.set("version", version);
      }
    } catch (err) {
      log.default.error(i18n.$t("TXT_CODE_version.versionDetectErr"), err);
    }
  };

  __fly_exp_1 = function getVersion(): unknown {
    return utils.default.get("version", "Unknown");
  };
}
const __fly_api = {
  initVersionManager: __fly_exp_0,
  getVersion: __fly_exp_1,
};
export default __fly_api;
