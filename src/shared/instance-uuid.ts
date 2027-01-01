/**
 * 实例 UUID 品牌构造器：把外部/生成的字符串收窄为 InstanceUuid。
 */
import type { InstanceUuid } from "@flymanager/contracts/brand-types";

let __fly_exp_0;
{
  __fly_exp_0 = function asInstanceUuid(value: string): InstanceUuid {
    return value as InstanceUuid;
  };
}

const __fly_api = {
  asInstanceUuid: __fly_exp_0,
};
export default __fly_api;
