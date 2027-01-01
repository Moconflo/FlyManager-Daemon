import __fly_ext_0 from "../../platform/file-system.js";
import __fly_ext_1 from "os";
import __fly_ext_2 from "path";
/**
 * 文件名校验/上传清理/跨平台路径拼接（files 模块）。
 */

const INVALID_FILE_NAME_CHARS = new Set(["/", "\\", "|", "?", "*", ">", "<", ";", '"']);

import __fly_dep_0 from "../../shared/type-guards.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const asString = __fly_dep_0.asString;
  const asRecord = __fly_dep_0.asRecord;

  const fsExtra = __fly_ext_0;
  const os = __fly_ext_1;
  const path = __fly_ext_2;

  __fly_exp_0 = function checkFileName(value: string): boolean {
    return Array.from(value).every((char) => !INVALID_FILE_NAME_CHARS.has(char));
  };

  __fly_exp_1 = function clearUploadFiles(files: unknown): void {
    if (!files) return;
    for (const item of Array.isArray(files) ? files : [files]) {
      fsExtra.remove(asString(asRecord(item).filepath) ?? "", () => {});
    }
  };

  function win32Join(...segments: string[]): string {
    if (!segments.length) return ".";
    return segments.slice(1).reduce((filePath, nextPath) => {
      return path.win32.parse(nextPath).root ? nextPath : path.normalize(path.join(filePath, nextPath));
    }, segments[0]!);
  }

  __fly_exp_2 = function normalizedJoin(...segments: string[]): string {
    if (os.platform() === "win32") {
      return win32Join(...segments);
    }
    return path.normalize(path.join(...segments));
  };
}
const __fly_api = {
  checkFileName: __fly_exp_0,
  clearUploadFiles: __fly_exp_1,
  normalizedJoin: __fly_exp_2,
};
export default __fly_api;
