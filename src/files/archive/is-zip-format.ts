import __fly_ext_0 from "child_process";
import __fly_ext_1 from "fs";
import __fly_ext_2 from "fs/promises";
import __fly_ext_3 from "path";
import __fly_ext_4 from "util";
/**
 * 压缩包格式/分卷判断与 7z 状态检查（files 模块）。
 */
import type * as NodeChildProcessType from "node:child_process";

import type * as NodeUtilType from "node:util";

import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../../platform/pty-path-frpc.js";
import __fly_dep_3 from "../../platform/i18next-translate.js";
import __fly_dep_4 from "../../platform/log4js-max-log.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const errorMessageModule = __fly_dep_1;
  const errorMessage = errorMessageModule.errorMessage;
  const childProcess = __fly_ext_0 as unknown as { execFile: typeof NodeChildProcessType.execFile };
  const fs = __fly_ext_1;
  const fsPromises = __fly_ext_2;
  const path = __fly_ext_3;
  const util = __fly_ext_4 as unknown as { promisify: typeof NodeUtilType.promisify };
  const paths = __fly_dep_2;
  const i18n = __fly_dep_3;
  const logModule = __fly_dep_4;
  const log = logModule;
  const execFileAsync = util.promisify(childProcess.execFile);

  function extensionOf(filePath: string): string {
    return path.extname(filePath).toLowerCase();
  }

  __fly_exp_0 = function isZipFormat(filePath: string): boolean {
    return extensionOf(filePath) === ".zip";
  };

  __fly_exp_1 = function isMultiVolume(filePath: string): boolean {
    const extension = extensionOf(filePath);
    const dir = path.dirname(filePath);
    const basename = path.basename(filePath);
    let target: string | null;
    if (extension === ".zip") {
      target = path.join(dir, path.basename(filePath, ".zip") + ".z01");
    } else if (extension === ".7z") {
      target = path.join(dir, path.basename(filePath, ".7z") + ".7z.001");
    } else if (extension === ".rar") {
      target = basename.includes(".part1.rar")
        ? path.join(dir, basename.replace(".part1.rar", "") + ".part2.rar")
        : path.join(dir, path.basename(filePath, ".rar") + ".r00");
    } else {
      target = null;
    }
    return typeof target === "string" && fs.existsSync(target);
  };

  __fly_exp_2 = function getFileExtension(filePath: string): string {
    return extensionOf(filePath).substring(1) || "unknown";
  };

  let verified = false;
  __fly_exp_3 = async function check7zipStatus(): Promise<boolean> {
    try {
      if (verified) {
        return true;
      }
      if (!fs.existsSync(paths.SEVEN_ZIP_PATH)) {
        return false;
      }
      try {
        await fsPromises.chmod(paths.SEVEN_ZIP_PATH, 493);
      } catch (err) {
        log.default.warn(i18n.$t("TXT_CODE_9ade0fb8", { message: errorMessage(err) }));
      }
      const { stdout } = await execFileAsync(paths.SEVEN_ZIP_PATH, ["i"], { timeout: 5000 });
      if (stdout.includes("7-Zip") && stdout.includes("Copyright")) {
        log.default.info(i18n.$t("TXT_CODE_a7c73a51", { info: stdout.split("\n")[1]!.trim() }));
        verified = true;
        return true;
      }
      return false;
    } catch {
      return false;
    }
  };
}
const __fly_api = {
  isZipFormat: __fly_exp_0,
  isMultiVolume: __fly_exp_1,
  getFileExtension: __fly_exp_2,
  check7zipStatus: __fly_exp_3,
};
export default __fly_api;
