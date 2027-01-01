/**
 * 调整 TTY 终端尺寸（instances 模块）。
 */

interface TtyCtx {
  process?: { resize?: (w: number, h: number) => void };
  computeTerminalSize(): { w: number; h: number };
}

import __fly_dep_0 from "../lifecycle/base-command.js";
let __fly_exp_0;
{
  const errors = __fly_dep_0;

  class ResizeTTY extends errors.default {
    constructor() {
      super("ResizeTTY");
    }

    override async exec(value: TtyCtx): Promise<void> {
      const ctx = value;
      const process = ctx.process;
      if (typeof process?.resize !== "function") {
        return;
      }
      const terminalSize = ctx.computeTerminalSize();
      process.resize(terminalSize.w, terminalSize.h);
    }
  }

  __fly_exp_0 = ResizeTTY;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
