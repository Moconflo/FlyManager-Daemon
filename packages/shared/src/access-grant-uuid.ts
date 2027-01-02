/**
 * 授权码 UUID 品牌构造器：把归一化后的授权码字符串收窄为 AccessGrantUuid。
 */
import type { AccessGrantUuid } from "@flymanager/contracts/brand-types";

let __fly_exp_0;
{
  __fly_exp_0 = function asAccessGrantUuid(value: string): AccessGrantUuid {
    return value as AccessGrantUuid;
  };
}

const __fly_api = {
  asAccessGrantUuid: __fly_exp_0,
};
export default __fly_api;
