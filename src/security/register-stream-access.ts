/**
 * 流访问授权撤销器注册表（security 模块）。
 */

interface StreamAccessRevocationResult {
  activeSessions: number;
  activeBindings: number;
}

/** 撤销结果会合并进 socket 响应，因此约定为对象（字段由注册方决定）。 */
type StreamAccessRevocation = Record<string, unknown>;
type StreamAccessGrantRevoker = (value: unknown) => StreamAccessRevocation;

let __fly_exp_0;
let __fly_exp_1;
{
  let handler: StreamAccessGrantRevoker = () =>
    ({
      activeSessions: 0,
      activeBindings: 0,
    }) satisfies StreamAccessRevocationResult;

  __fly_exp_0 = function registerStreamAccessGrantRevoker(value: StreamAccessGrantRevoker): void {
    handler = value;
  };

  __fly_exp_1 = function revokeStreamAccessGrant(value: unknown): StreamAccessRevocation {
    return handler(value);
  };
}
const __fly_api = {
  registerStreamAccessGrantRevoker: __fly_exp_0,
  revokeStreamAccessGrant: __fly_exp_1,
};
export default __fly_api;
