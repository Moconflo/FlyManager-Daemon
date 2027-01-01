/**
 * 日志脱敏摘要工具（platform 模块）。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

function summarizeInstanceConfigForLog(value: unknown): { configuredFields: string[] } {
  return {
    configuredFields: value && typeof value === "object" && !Array.isArray(value) ? Object.keys(value).sort() : [],
  };
}

function summarizeCommandForLog(value: unknown): { configured: boolean; argumentCount: number | undefined } {
  if (Array.isArray(value)) {
    return { configured: value.length > 0, argumentCount: Math.max(0, value.length - 1) };
  }
  return { configured: Boolean(String(value ?? "").trim()), argumentCount: undefined };
}

function summarizeTextForLog(value: unknown): { configured: boolean; byteLength: number; lineCount: number } {
  const text = String(value ?? "");
  return {
    configured: Boolean(text.trim()),
    byteLength: Buffer.byteLength(text),
    lineCount: text ? text.split(/\r?\n/).length : 0,
  };
}

function summarizeScheduleTaskForLog(value: unknown): {
  instanceUuid: string;
  name: string;
  scheduleType: unknown;
  actionCount: number;
  actionTypes: string[];
} {
  const task = asRecord(value);
  const actions = Array.isArray(task.actions) ? task.actions : [];
  return {
    instanceUuid: String(task.instanceUuid ?? ""),
    name: String(task.name ?? ""),
    scheduleType: task.type,
    actionCount: actions.length,
    actionTypes: actions.map((item) => String(item && typeof item === "object" ? (asRecord(item).type ?? "") : "")),
  };
}

function summarizeExternalUrlForLog(value: unknown): string {
  try {
    const url = new URL(String(value ?? ""));
    return url.protocol + "//" + url.host + url.pathname;
  } catch {
    return "<invalid-url>";
  }
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  __fly_exp_0 = summarizeInstanceConfigForLog;
  __fly_exp_1 = summarizeCommandForLog;
  __fly_exp_2 = summarizeTextForLog;
  __fly_exp_3 = summarizeScheduleTaskForLog;
  __fly_exp_4 = summarizeExternalUrlForLog;
}
const __fly_api = {
  summarizeInstanceConfigForLog: __fly_exp_0,
  summarizeCommandForLog: __fly_exp_1,
  summarizeTextForLog: __fly_exp_2,
  summarizeScheduleTaskForLog: __fly_exp_3,
  summarizeExternalUrlForLog: __fly_exp_4,
};
export default __fly_api;
