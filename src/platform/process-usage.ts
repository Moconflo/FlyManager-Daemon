/**
 * 进程资源采样适配器：把 pidusage 归一化为 ProcessUsagePort。
 */
import pidusage from "pidusage";
import type { ProcessUsagePort } from "@flymanager/contracts/types";

let __fly_exp_0;
{
  __fly_exp_0 = function createProcessUsage(): ProcessUsagePort {
    return {
      get(pid) {
        return pidusage(pid);
      },
    };
  };
}

const __fly_api = {
  createProcessUsage: __fly_exp_0,
};
export default __fly_api;
