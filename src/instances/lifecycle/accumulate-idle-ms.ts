/**
 * 空转时长累计（instances 模块）。
 */

function accumulateIdleMs(
  previousCpu: unknown,
  previousMemory: unknown,
  zeroSince: number | null | undefined,
  now: number
): { zeroSince: number | null; idleNetMs: number } {
  if (
    typeof previousCpu !== "number" ||
    typeof previousMemory !== "number" ||
    !Number.isFinite(previousCpu) ||
    !Number.isFinite(previousMemory) ||
    previousCpu !== 0 ||
    previousMemory !== 0
  ) {
    return { zeroSince: null, idleNetMs: 0 };
  }
  const since = zeroSince ?? now;
  return { zeroSince: since, idleNetMs: Math.max(0, now - since) };
}

let __fly_exp_0;
{
  __fly_exp_0 = accumulateIdleMs;
}
const __fly_api = {
  accumulateIdleMs: __fly_exp_0,
};
export default __fly_api;
