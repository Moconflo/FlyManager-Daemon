/**
 * sanitizeClientErrorPayload（shared 模块）。
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function asRecord(value: unknown): Record<string, unknown> {
  return isRecord(value) ? value : {};
}

const SECRET_KEY_PATTERN =
  /^(?:apiKey|adminApiKey|adminCapability|key|password|passWord|secret|token|accessToken|authorization|cookie)$/i;
const PATH_PATTERN = /(["'])(?:(?:[A-Za-z]:[\\/])|\/)[^"'\r\n]*\1/g;
const URL_CREDENTIALS_PATTERN = /(https?:\/\/)[^\s/:@]+:[^\s/@]+@/gi;

function redactText(text: string, secrets: string[]): string {
  let redacted = text.replace(PATH_PATTERN, "$1[redacted-path]$1");
  redacted = redacted.replace(URL_CREDENTIALS_PATTERN, "$1[redacted-credentials]@");
  for (const secret of secrets) {
    if (secret) {
      redacted = redacted.split(secret).join("[redacted-secret]");
    }
  }
  return redacted;
}

function sanitizeClientErrorPayload(
  value: unknown,
  secretValues: readonly unknown[] = [],
  depth = 0,
  seen: WeakSet<object> = new WeakSet()
): unknown {
  const secrets = secretValues
    .map((item) => String(item ?? ""))
    .filter((item) => item.length >= 4)
    .sort((a, b) => b.length - a.length);

  if (value instanceof Error) return redactText(value.toString(), secrets);
  if (typeof value === "string") return redactText(value, secrets);
  if (value == null || typeof value !== "object") return value;
  if (depth >= 6 || seen.has(value)) return "[redacted-error-detail]";

  seen.add(value);
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeClientErrorPayload(item, secrets, depth + 1, seen));
  }
  const result: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(asRecord(value))) {
    result[key] = SECRET_KEY_PATTERN.test(key)
      ? "[redacted-secret]"
      : sanitizeClientErrorPayload(item, secrets, depth + 1, seen);
  }
  return result;
}

let __fly_exp_0;
{
  __fly_exp_0 = sanitizeClientErrorPayload;
}
const __fly_api = {
  sanitizeClientErrorPayload: __fly_exp_0,
};
export default __fly_api;
