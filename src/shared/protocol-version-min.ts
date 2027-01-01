/**
 * 协议版本常量与兼容判断（shared 模块）。
 */

const PROTOCOL_VERSION = 1;
const MIN_SUPPORTED_PROTOCOL_VERSION = 1;

function isSupportedProtocolVersion(value: number): boolean {
  return value >= MIN_SUPPORTED_PROTOCOL_VERSION && value <= PROTOCOL_VERSION;
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  __fly_exp_0 = PROTOCOL_VERSION;
  __fly_exp_1 = MIN_SUPPORTED_PROTOCOL_VERSION;
  __fly_exp_2 = isSupportedProtocolVersion;
}
const __fly_api = {
  PROTOCOL_VERSION: __fly_exp_0,
  MIN_SUPPORTED_PROTOCOL_VERSION: __fly_exp_1,
  isSupportedProtocolVersion: __fly_exp_2,
};
export default __fly_api;
