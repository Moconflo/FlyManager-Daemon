/**
 * daemon 协议事件名常量（shared 模块）。
 */

const DaemonProtocolEvent = {
  ProxyStatus: "proxy/status",
  ProxyRefresh: "proxy/refresh",
  ProxyRelease: "proxy/release",
  ProxyAssign: "proxy/assign",
} as const;

const InstanceStreamEvent = {
  Stdout: "instance/stdout",
  Stopped: "instance/stopped",
  Opened: "instance/opened",
  Failure: "instance/failure",
} as const;

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = DaemonProtocolEvent;
  __fly_exp_1 = InstanceStreamEvent;
}
const __fly_api = {
  DaemonProtocolEvent: __fly_exp_0,
  InstanceStreamEvent: __fly_exp_1,
};
export default __fly_api;
