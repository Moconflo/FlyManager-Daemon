/**
 * 异步任务 ID 品牌构造器：把生成的字符串收窄为 TaskId。
 */
import type { TaskId } from "@flymanager/contracts/brand-types";

let __fly_exp_0;
{
  __fly_exp_0 = function asTaskId(value: string): TaskId {
    return value as TaskId;
  };
}

const __fly_api = {
  asTaskId: __fly_exp_0,
};
export default __fly_api;
