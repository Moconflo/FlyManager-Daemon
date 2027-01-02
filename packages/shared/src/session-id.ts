/**
 * 上传/下载会话 ID 品牌构造器：把生成的会话 ID 收窄为 SessionId。
 */
import type { SessionId } from "@flymanager/contracts/brand-types";

let __fly_exp_0;
{
  __fly_exp_0 = function asSessionId(value: string): SessionId {
    return value as SessionId;
  };
}

const __fly_api = {
  asSessionId: __fly_exp_0,
};
export default __fly_api;
