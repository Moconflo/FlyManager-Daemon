/**
 * 敏感字段集合与配置过滤（security 模块）。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

const INSTANCE_CONTROL_TARGET_FIELDS = ["pingConfig", "enableRcon", "rconIp", "rconPort", "rconPassword"];

const SENSITIVE_INSTANCE_FIELDS = new Set<string>([
  "endTime",
  "assignmentLimit",
  "processType",
  "type",
  "cwd",
  "runAs",
  "startCommand",
  "updateCommand",
  "category",
  "basePort",
  "isSuspended",
  "suspendedAt",
  "suspendedBy",
  "suspendReason",
  "commercePaymentHold",
  "polarisReviewHold",
  "commercePaymentHoldReason",
  "commercePaymentHoldAt",
  ...INSTANCE_CONTROL_TARGET_FIELDS,
  "_packageDNA",
]);

const SENSITIVE_DOCKER_FIELDS = new Set<string>([
  "updateCommandImage",
  "image",
  "extraVolumes",
  "containerName",
  "networkMode",
  "ports",
  "memory",
  "memorySwap",
  "memorySwappiness",
  "cpuUsage",
  "cpusetCpus",
  "maxSpace",
  "io",
  "network",
  "labels",
  "capAdd",
  "capDrop",
  "devices",
  "privileged",
  "uploadSpeedLimit",
  "downloadSpeedLimit",
  "gpuEnabled",
  "gpuCount",
  "gpuDeviceIds",
  "gpuDriver",
  "deviceReadBps",
  "deviceWriteBps",
]);

const UNSAFE_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function filterSensitiveConfig(config: Record<string, unknown>, allowedFields?: unknown): Record<string, unknown>;
function filterSensitiveConfig(config: unknown, allowedFields: unknown): unknown;
function filterSensitiveConfig(config: unknown, allowedFields: unknown): unknown {
  if (!config || typeof config !== "object") return config;
  const allowed = new Set<string>(Array.isArray(allowedFields) ? allowedFields.map(String) : []);
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(asRecord(config))) {
    if (UNSAFE_KEYS.has(key)) continue;
    if (SENSITIVE_INSTANCE_FIELDS.has(key) && !allowed.has(key)) continue;
    if (key === "docker" && value && typeof value === "object" && !Array.isArray(value)) {
      const docker: Record<string, unknown> = {};
      for (const [dockerKey, dockerValue] of Object.entries(asRecord(value))) {
        if (UNSAFE_KEYS.has(dockerKey)) continue;
        if (SENSITIVE_DOCKER_FIELDS.has(dockerKey) && !allowed.has("docker." + dockerKey)) continue;
        docker[dockerKey] = dockerValue;
      }
      result[key] = docker;
      continue;
    }
    result[key] = value;
  }
  return result;
}

const ALL_SENSITIVE_FIELDS = [
  ...Array.from(SENSITIVE_INSTANCE_FIELDS),
  ...Array.from(SENSITIVE_DOCKER_FIELDS).map((field) => "docker." + field),
];

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  __fly_exp_0 = INSTANCE_CONTROL_TARGET_FIELDS;
  __fly_exp_1 = SENSITIVE_INSTANCE_FIELDS;
  __fly_exp_2 = SENSITIVE_DOCKER_FIELDS;
  __fly_exp_3 = filterSensitiveConfig;
  __fly_exp_4 = ALL_SENSITIVE_FIELDS;
}
const __fly_api = {
  INSTANCE_CONTROL_TARGET_FIELDS: __fly_exp_0,
  SENSITIVE_INSTANCE_FIELDS: __fly_exp_1,
  SENSITIVE_DOCKER_FIELDS: __fly_exp_2,
  filterSensitiveConfig: __fly_exp_3,
  ALL_SENSITIVE_FIELDS: __fly_exp_4,
};
export default __fly_api;
