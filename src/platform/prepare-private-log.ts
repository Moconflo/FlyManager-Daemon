import __fly_ext_0 from "@flymanager/runtime-ports/fs";
import __fly_ext_1 from "node:path";
/**
 * 私有日志目录/文件安全准备（platform 模块）。
 */
import type { Stats } from "node:fs";

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "../shared/error-shape.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const AppError = __fly_dep_0.AppError;

  const rawErrorCode = __fly_dep_1.rawErrorCode;
  const fs = __fly_ext_0;
  const path = __fly_ext_1;

  function deny(message: string): never {
    throw new AppError("PREPARE_PRIVATE_LOG_ERROR", message);
  }

  function preparePrivateLogDirectory(targetPath: string): void {
    fs.mkdirSync(targetPath, { recursive: true, mode: 0o700 });
    const stat = fs.lstatSync(targetPath);
    if (stat.isSymbolicLink() || !stat.isDirectory()) {
      deny("Daemon log path is not allowed");
    }
  }

  function assertExistingLogFileSafe(targetPath: string): void {
    let stat: Stats;
    try {
      stat = fs.lstatSync(targetPath);
    } catch (err) {
      if (rawErrorCode(err) === "ENOENT") {
        return;
      }
      throw err;
    }
    if (stat.isSymbolicLink() || !stat.isFile() || stat.nlink > 1) {
      deny("Daemon log path is not allowed");
    }
  }

  function preparePrivateLogFile(directory: string, filePath: string): void {
    preparePrivateLogDirectory(directory);
    if (path.dirname(path.resolve(filePath)) !== path.resolve(directory)) {
      deny("Daemon log path is not allowed");
    }
    try {
      const handle = fs.openSync(filePath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
      fs.closeSync(handle);
    } catch (err) {
      if (rawErrorCode(err) !== "EEXIST") {
        throw err;
      }
      assertExistingLogFileSafe(filePath);
    }
  }

  __fly_exp_0 = preparePrivateLogDirectory;
  __fly_exp_1 = assertExistingLogFileSafe;
  __fly_exp_2 = preparePrivateLogFile;
}
const __fly_api = {
  preparePrivateLogDirectory: __fly_exp_0,
  assertExistingLogFileSafe: __fly_exp_1,
  preparePrivateLogFile: __fly_exp_2,
};
export default __fly_api;
