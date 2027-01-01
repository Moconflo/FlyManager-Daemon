/**
 * 停止/强杀超时常量（instances 模块）。
 */

const STOP_FORCE_KILL_TIMEOUT_MS = 600000;
const STOP_FORCE_KILL_SETTLE_TIMEOUT_MS = 30000;
const DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS = 20000;

function isInterruptStopCommand(value: unknown): boolean {
  const commands = String(value ?? "")
    .split(/\r?\n/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return commands.length === 0 || commands.every((item) => item === "^c");
}

function resolveStopForceKillTimeoutMs(value: { processType?: unknown; stopCommand?: unknown }): number {
  if (String(value.processType ?? "") === "docker" && isInterruptStopCommand(value.stopCommand)) {
    return DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS;
  }
  return STOP_FORCE_KILL_TIMEOUT_MS;
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  __fly_exp_0 = STOP_FORCE_KILL_TIMEOUT_MS;
  __fly_exp_1 = STOP_FORCE_KILL_SETTLE_TIMEOUT_MS;
  __fly_exp_2 = DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS;
  __fly_exp_3 = isInterruptStopCommand;
  __fly_exp_4 = resolveStopForceKillTimeoutMs;
}
const __fly_api = {
  STOP_FORCE_KILL_TIMEOUT_MS: __fly_exp_0,
  STOP_FORCE_KILL_SETTLE_TIMEOUT_MS: __fly_exp_1,
  DOCKER_INTERRUPT_STOP_FORCE_KILL_TIMEOUT_MS: __fly_exp_2,
  isInterruptStopCommand: __fly_exp_3,
  resolveStopForceKillTimeoutMs: __fly_exp_4,
};
export default __fly_api;
