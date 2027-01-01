import __fly_ext_0 from "./file-system.js";
import __fly_ext_1 from "path";
/**
 * 运行依赖工具存在性检查（platform 模块）。
 */
import type { Stats } from "node:fs";

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "../shared/error-shape.js";
import __fly_dep_2 from "./pty-path-frpc.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const AppError = __fly_dep_0.AppError;

  const rawErrorCode = __fly_dep_1.rawErrorCode;
  const fsExtra = __fly_ext_0 as unknown as { lstatSync(path: string): Stats };
  const path = __fly_ext_1 as unknown as { basename(p: string): string };
  const paths = __fly_dep_2;

  function buildMissingDependencyMessage(targetPath: string): string {
    return "Required runtime tool is missing: " + path.basename(targetPath);
  }

  function assertRuntimeTool(targetPath: string): void {
    let stat: Stats;
    try {
      stat = fsExtra.lstatSync(targetPath);
    } catch (err) {
      if (rawErrorCode(err) === "ENOENT") {
        throw new AppError("BUILD_MISSING_DEPENDENCY_ERROR", buildMissingDependencyMessage(targetPath));
      }
      throw err;
    }
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size <= 0) {
      throw new AppError(
        "BUILD_MISSING_DEPENDENCY_ERROR",
        "Required runtime tool is invalid: " + path.basename(targetPath)
      );
    }
    if (process.platform !== "win32" && !(stat.mode & 73)) {
      throw new AppError(
        "BUILD_MISSING_DEPENDENCY_ERROR",
        "Required runtime tool is not executable: " + path.basename(targetPath)
      );
    }
  }

  __fly_exp_0 = buildMissingDependencyMessage;
  __fly_exp_1 = function checkDependencies(): void {
    [paths.GOLANG_ZIP_PATH, paths.PTY_PATH, paths.SEVEN_ZIP_PATH].forEach(assertRuntimeTool);
  };
}
const __fly_api = {
  buildMissingDependencyMessage: __fly_exp_0,
  checkDependencies: __fly_exp_1,
};
export default __fly_api;
