/**
 * 空命令执行器（NullCommand）（instances 模块）。
 */

import __fly_dep_0 from "../lifecycle/base-command.js";
let __fly_exp_0;
{
  const errors = __fly_dep_0;

  class NullCommand extends errors.default {
    constructor() {
      super("NullCommand");
    }

    override async exec(): Promise<void> {
      // 空命令
    }
  }

  __fly_exp_0 = NullCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
