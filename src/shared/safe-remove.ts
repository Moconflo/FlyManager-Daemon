import __fly_ext_0 from "../platform/file-system.js";
/**
 * safeRemove（带重试的删除）（shared 模块）。
 */

const RETRYABLE_CODES = new Set(["ENOTEMPTY", "EBUSY", "EPERM", "EACCES"]);

import __fly_dep_0 from "./error-shape.js";
import __fly_dep_1 from "./sleep.js";

let __fly_exp_0;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;

  function isRetryable(err: unknown): boolean {
    const code = rawErrorCode(err);
    return Boolean(code) && RETRYABLE_CODES.has(String(code));
  }

  const fsExtra = __fly_ext_0 as unknown as { remove(target: string): Promise<void> };
  const sleepModule = __fly_dep_1;

  __fly_exp_0 = async function safeRemove(target: string, retries = 8): Promise<void> {
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      try {
        await fsExtra.remove(target);
        return;
      } catch (err) {
        if (rawErrorCode(err) === "ENOENT") {
          return;
        }
        lastError = err;
        if (!isRetryable(err) || attempt >= retries) {
          break;
        }
        await sleepModule.sleep(Math.min(1000, (attempt + 1) * 100));
      }
    }
    throw lastError;
  };
}
const __fly_api = {
  safeRemove: __fly_exp_0,
};
export default __fly_api;
