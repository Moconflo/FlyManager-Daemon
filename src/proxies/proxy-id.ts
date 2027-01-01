/**
 * 代理记录 ID 品牌构造器：把外部/持久化的字符串收窄为 ProxyId。
 */
import type { ProxyId } from "@flymanager/contracts/brand-types";

let __fly_exp_0;
{
  __fly_exp_0 = function asProxyId(value: string): ProxyId {
    return value as ProxyId;
  };
}

const __fly_api = {
  asProxyId: __fly_exp_0,
};
export default __fly_api;
