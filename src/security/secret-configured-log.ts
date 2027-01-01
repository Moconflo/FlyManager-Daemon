/**
 * secretConfiguredLogValue / safeErrorLogMetadata（security 模块）。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/;
const CODE_PATTERN = /^[A-Za-z0-9_.-]{1,64}$/;

function secretConfiguredLogValue(value: unknown): "[configured]" | "[not-configured]" {
  return String(value ?? "") ? "[configured]" : "[not-configured]";
}

interface SafeErrorMetadata {
  name: string;
  code?: string;
}

function safeErrorLogMetadata(value: unknown): SafeErrorMetadata {
  const input = asRecord(value);
  const name = String(input.name ?? "Error");
  const code = String(input.code ?? "");
  const metadata: SafeErrorMetadata = {
    name: NAME_PATTERN.test(name) ? name : "Error",
  };
  if (CODE_PATTERN.test(code)) {
    metadata.code = code;
  }
  return metadata;
}

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = secretConfiguredLogValue;
  __fly_exp_1 = safeErrorLogMetadata;
}
const __fly_api = {
  secretConfiguredLogValue: __fly_exp_0,
  safeErrorLogMetadata: __fly_exp_1,
};
export default __fly_api;
