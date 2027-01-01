/**
 * 调整 docker 容器 TTY 尺寸（instances 模块）。
 */

interface ResizeCtx {
  process?: { container?: { resize?: (size: { h: number; w: number }) => unknown } };
  computeTerminalSize(): { h: number; w: number };
}

import __fly_dep_0 from "../lifecycle/base-command.js";
let __fly_exp_0;
{
  const errors = __fly_dep_0;

  class ResizeContainerTTY extends errors.default {
    constructor() {
      super("ResizeTTY");
    }

    override async exec(value: ResizeCtx): Promise<void> {
      const ctx = value;
      const container = ctx.process?.container;
      if (typeof container?.resize !== "function") {
        return;
      }
      const terminalSize = ctx.computeTerminalSize();
      await container.resize({ h: terminalSize.h, w: terminalSize.w });
    }
  }

  __fly_exp_0 = ResizeContainerTTY;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
