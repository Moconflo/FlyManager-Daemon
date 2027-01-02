import __fly_process_0 from "@flymanager/runtime-ports/process";
import __fly_ext_1 from "util";
/**
 * getLinuxSystemId / getRunAsUserParams（shared 模块）。
 */
import type * as NodeUtilType from "node:util";
import type { ProcessPort } from "@flymanager/contracts/types";

interface LinuxSystemId {
  uid: number;
  gid: number;
}

interface RunAsUserParams {
  uid?: number | undefined;
  gid?: number | undefined;
  isEnableRunAs: boolean;
  runAsName?: string | undefined;
}

const USERNAME_PATTERN = /^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,31}$/;

function parseIdOutput(text: string): number {
  return parseInt(text.trim(), 10);
}

import __fly_dep_0 from "./app-error.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const AppError = __fly_dep_0.AppError;

  function normalizeRunAsName(value: unknown): string {
    if (!value || typeof value !== "string" || value.trim() === "") {
      throw new AppError("GET_LINUX_SYSTEM_ERROR", '"Run As User" Error: Username must be a non-empty string');
    }
    if (!USERNAME_PATTERN.test(value)) {
      throw new AppError("GET_LINUX_SYSTEM_ERROR", '"Run As User" Error: Username contains unsafe characters');
    }
    return value;
  }

  const util = __fly_ext_1 as unknown as { promisify: typeof NodeUtilType.promisify };
  function execId(
    flag: string,
    user: string,
    processPort: ProcessPort = __fly_process_0
  ): Promise<{ stdout: string; stderr: string }> {
    return util.promisify(processPort.execFile)("id", [flag, "--", user], { timeout: 5000, encoding: "utf8" });
  }

  async function getLinuxSystemId(
    runAsName: string,
    processPort: ProcessPort = __fly_process_0
  ): Promise<LinuxSystemId> {
    const userName = normalizeRunAsName(runAsName);
    try {
      const [uidResult, gidResult] = await Promise.all([
        execId("-u", userName, processPort),
        execId("-g", userName, processPort),
      ]);
      if (uidResult.stderr || gidResult.stderr) {
        throw new AppError("GET_LINUX_SYSTEM_ERROR", "Command error: " + (uidResult.stderr || gidResult.stderr));
      }
      const uid = parseIdOutput(uidResult.stdout);
      const gid = parseIdOutput(gidResult.stdout);
      if (isNaN(uid) || isNaN(gid)) {
        throw new AppError("GET_LINUX_SYSTEM_ERROR", "Failed to parse UID or GID: Invalid output from id command");
      }
      return { uid, gid };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      throw new AppError(
        "GET_LINUX_SYSTEM_ERROR",
        'Unable to retrieve UID/GID for user "' + userName + '": ' + message
      );
    }
  }

  __fly_exp_0 = getLinuxSystemId;
  __fly_exp_1 = async function getRunAsUserParams(
    value: { config: { runAs?: string } },
    processPort: ProcessPort = __fly_process_0
  ): Promise<RunAsUserParams> {
    const runAsName = value.config.runAs;
    if (typeof runAsName !== "string" || !runAsName.trim() || process.platform === "win32") {
      return { uid: undefined, gid: undefined, isEnableRunAs: false, runAsName };
    }
    const { uid, gid } = await getLinuxSystemId(runAsName, processPort);
    return { uid, gid, isEnableRunAs: true, runAsName };
  };
}
const __fly_api = {
  getLinuxSystemId: __fly_exp_0,
  getRunAsUserParams: __fly_exp_1,
};
export default __fly_api;
