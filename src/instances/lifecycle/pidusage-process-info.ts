/**
 * 进程信息（pidusage）（instances 模块）。
 */

interface ProcessInfoCtx {
  process?: { pid?: number };
}

import type { ProcessUsagePort } from "@flymanager/contracts/types";

import __fly_dep_0 from "./base-command.js";

let __fly_exp_0;
{
  const errors = __fly_dep_0;

  class ProcessInfoCommand extends errors.default {
    processUsage: ProcessUsagePort;

    constructor(processUsage: ProcessUsagePort) {
      super("ProcessInfo");
      this.processUsage = processUsage;
    }

    override async exec(value: ProcessInfoCtx): Promise<unknown> {
      const pid = value.process?.pid;
      if (pid) {
        return this.processUsage.get(pid);
      }
      return {
        cpu: 0,
        memory: 0,
        ppid: 0,
        pid: 0,
        ctime: 0,
        elapsed: 0,
        timestamp: 0,
      };
    }
  }

  __fly_exp_0 = ProcessInfoCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
