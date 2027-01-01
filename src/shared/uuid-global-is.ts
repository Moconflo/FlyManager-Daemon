/**
 * 全局实例 UUID 判断（shared 模块）。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

const GLOBAL_INSTANCE_UUID = "global0001";

function isGlobalInstanceUuid(value: unknown): boolean {
  return String(value ?? "") === GLOBAL_INSTANCE_UUID;
}

function requestTargetsGlobalInstance(value: unknown): boolean {
  if (!value || typeof value !== "object") return false;
  const target = asRecord(value);
  if (isGlobalInstanceUuid(target.instanceUuid)) return true;
  if (isGlobalInstanceUuid(target.targetInstanceUuid)) return true;
  const instanceUuids = target.instanceUuids;
  if (Array.isArray(instanceUuids) && instanceUuids.some((item) => isGlobalInstanceUuid(item))) {
    return true;
  }
  const parameter = target.parameter;
  return !!parameter && typeof parameter === "object" && requestTargetsGlobalInstance(parameter);
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  __fly_exp_0 = GLOBAL_INSTANCE_UUID;
  __fly_exp_1 = isGlobalInstanceUuid;
  __fly_exp_2 = requestTargetsGlobalInstance;
}
const __fly_api = {
  GLOBAL_INSTANCE_UUID: __fly_exp_0,
  isGlobalInstanceUuid: __fly_exp_1,
  requestTargetsGlobalInstance: __fly_exp_2,
};
export default __fly_api;
