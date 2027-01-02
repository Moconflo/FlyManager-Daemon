import __fly_ext_0 from "@flymanager/runtime-ports/fs";
import __fly_ext_1 from "node:path";
/**
 * 实例自动启动跳过标记消费（instances 模块）。
 */

const INSTANCE_AUTOSTART_SKIP_MARKER = ".skip-instance-autostart-once";

import __fly_dep_0 from "../../shared/error-shape.js";
import __fly_dep_1 from "../../shared/app-error.js";

let __fly_exp_0;
let __fly_exp_1;
{
  const rawErrorCode = __fly_dep_0.rawErrorCode;
  const errorMessageModule = __fly_dep_1;
  const errorMessage = errorMessageModule.errorMessage;
  const fs = __fly_ext_0;
  const path = __fly_ext_1;

  __fly_exp_0 = INSTANCE_AUTOSTART_SKIP_MARKER;

  __fly_exp_1 = function consumeInstanceAutostartSkipMarker(
    value: string | undefined = process.env.FLYMANAGER_INSTALL_DIR
  ): { skip: boolean; markerPath?: string; warning?: string } {
    const targetPath = String(value || "").trim();
    if (!targetPath) {
      return { skip: false };
    }
    if (!path.isAbsolute(targetPath)) {
      return {
        skip: false,
        warning: "FLYMANAGER_INSTALL_DIR is not absolute; ignoring the instance auto-start guard.",
      };
    }
    const markerPath = path.join(path.resolve(targetPath), "daemon", "data", INSTANCE_AUTOSTART_SKIP_MARKER);
    try {
      const stat = fs.lstatSync(markerPath);
      if (stat.isSymbolicLink() || !stat.isFile()) {
        return {
          skip: false,
          markerPath,
          warning: "Instance auto-start guard is not a regular file: " + markerPath,
        };
      }
      fs.unlinkSync(markerPath);
      return { skip: true, markerPath };
    } catch (err) {
      if (rawErrorCode(err) === "ENOENT") {
        return { skip: false, markerPath };
      }
      return {
        skip: false,
        markerPath,
        warning:
          "Unable to consume the instance auto-start guard " + markerPath + ": " + String(errorMessage(err) || err),
      };
    }
  };
}
const __fly_api = {
  INSTANCE_AUTOSTART_SKIP_MARKER: __fly_exp_0,
  consumeInstanceAutostartSkipMarker: __fly_exp_1,
};
export default __fly_api;
