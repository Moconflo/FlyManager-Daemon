import __fly_ext_0 from "iconv-lite";
/**
 * 发送命令（含 ^C 退出处理）（instances 模块）。
 */
import type { InstanceProcessCommandTarget } from "@flymanager/contracts/instance-targets";

const CTRL_C = "\u0003";

import __fly_dep_0 from "../../platform/i18next-translate.js";
import __fly_dep_1 from "../lifecycle/base-command.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const i18n = __fly_dep_0;
  const iconvLite = __fly_ext_0 as unknown as { encode(value: string, encoding: string): Buffer };
  const BaseCommand = __fly_dep_1.default;

  function isExitCommand(value: InstanceProcessCommandTarget, text: unknown): boolean {
    if (String(text).toLowerCase() === "^c" && value.process) {
      if (value.config.terminalOption.pty || value.config.docker.image) {
        value.process.write(CTRL_C);
        value.process.write(value.getCrlfValue());
      } else {
        value.process.kill("SIGINT");
      }
      return true;
    }
    return text === CTRL_C && (value.process == null || (value.process.write(CTRL_C), true));
  }

  __fly_exp_0 = CTRL_C;
  __fly_exp_1 = isExitCommand;

  class SendCommand extends BaseCommand {
    constructor() {
      super("SendCommand");
    }

    override async exec(value: InstanceProcessCommandTarget, text: unknown): Promise<void> {
      if (isExitCommand(value, text)) {
        return;
      }
      const process = value == null ? undefined : value.process;
      if (process) {
        process.write(iconvLite.encode(String(text), value.config.ie));
        process.write(value.getCrlfValue());
      } else {
        value.failure(new Error(i18n.$t("TXT_CODE_command.instanceNotOpen")));
      }
    }
  }

  __fly_exp_2 = SendCommand;
}
const __fly_api = {
  CTRL_C: __fly_exp_0,
  isExitCommand: __fly_exp_1,
  default: __fly_exp_2,
};
export default __fly_api;
