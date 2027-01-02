/**
 * 上传停止/恢复令牌品牌构造器：把随机令牌字符串收窄为对应品牌。
 */
import type { UploadResumeToken, UploadStopToken } from "@flymanager/contracts/brand-types";

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = function asUploadStopToken(value: string): UploadStopToken {
    return value as UploadStopToken;
  };
  __fly_exp_1 = function asUploadResumeToken(value: string): UploadResumeToken {
    return value as UploadResumeToken;
  };
}

const __fly_api = {
  asUploadStopToken: __fly_exp_0,
  asUploadResumeToken: __fly_exp_1,
};
export default __fly_api;
