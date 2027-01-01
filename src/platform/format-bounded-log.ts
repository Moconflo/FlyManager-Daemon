import __fly_ext_0 from "node:util";
/**
 * 日志安全格式化（有界、脱敏、去循环）（platform 模块）。
 */

const MAX_STRING_LENGTH = 4096;
const TRUNCATED = "...[truncated]";

import __fly_dep_0 from "../shared/type-guards.js";

let __fly_exp_0;
{
  const asRecord = __fly_dep_0.asRecord;

  const util = __fly_ext_0;

  function truncate(value: string, maxLength: number): string {
    return value.length <= maxLength ? value : value.slice(0, Math.max(0, maxLength - 14)) + TRUNCATED;
  }

  function safeStringProperty(value: unknown, key: string): string {
    try {
      const item = asRecord(value)[key];
      return typeof item === "string" ? truncate(item, MAX_STRING_LENGTH) : "";
    } catch {
      return "";
    }
  }

  function setProperty(target: Record<string, unknown>, key: string, value: unknown): void {
    Object.defineProperty(target, key, { configurable: true, enumerable: true, value, writable: true });
  }

  function formatValue(value: unknown, depth: number, seen: WeakSet<object>): unknown {
    if (value == null) {
      return value;
    }
    switch (typeof value) {
      case "string":
        return truncate(value, MAX_STRING_LENGTH);
      case "boolean":
      case "number":
      case "bigint":
      case "undefined":
        return value;
      case "symbol":
        return "[Symbol " + truncate(value.description || "", 160) + "]";
      case "function":
        return "[Function]";
    }
    try {
      if (value instanceof Error) {
        const result: Record<string, unknown> = {
          name: safeStringProperty(value, "name") || "Error",
          message: safeStringProperty(value, "message"),
        };
        const stack = safeStringProperty(value, "stack");
        if (stack) {
          result.stack = stack;
        }
        const code: unknown = Object.getOwnPropertyDescriptor(value, "code")?.value;
        if (["number", "string"].includes(typeof code)) {
          result.code = formatValue(code, depth + 1, seen);
        }
        return result;
      }
      if (Buffer.isBuffer(value)) {
        const preview = value.subarray(0, 32).toString("hex");
        return "[Buffer bytes=" + value.length + " preview=" + preview + (value.length > 32 ? TRUNCATED : "") + "]";
      }
      if (value instanceof Date) {
        return Number.isFinite(value.getTime()) ? value.toISOString() : "Invalid Date";
      }
      if (ArrayBuffer.isView(value)) {
        return "[BinaryView bytes=" + value.byteLength + "]";
      }
    } catch {
      return "[Uninspectable object]";
    }
    if (depth >= 4) {
      return "[Object depth limit]";
    }
    if (seen.has(value)) {
      return "[Circular]";
    }
    seen.add(value);
    try {
      if (Array.isArray(value)) {
        const items: unknown[] = [];
        const limit = Math.min(value.length, 50);
        for (let index = 0; index < limit; index += 1) {
          items.push(formatValue(value[index], depth + 1, seen));
        }
        if (value.length > limit) {
          items.push("[" + (value.length - limit) + " more items]");
        }
        return items;
      }
      if (value instanceof Map) {
        const entries: unknown[] = [];
        let count = 0;
        for (const [key, item] of value) {
          if (count >= 50) {
            entries.push("[" + (value.size - count) + " more entries]");
            break;
          }
          entries.push([formatValue(key, depth + 1, seen), formatValue(item, depth + 1, seen)]);
          count += 1;
        }
        return { mapEntries: entries, size: value.size };
      }
      if (value instanceof Set) {
        const entries: unknown[] = [];
        let count = 0;
        for (const item of value) {
          if (count >= 50) {
            entries.push("[" + (value.size - count) + " more entries]");
            break;
          }
          entries.push(formatValue(item, depth + 1, seen));
          count += 1;
        }
        return { setEntries: entries, size: value.size };
      }
      const result: Record<string, unknown> = {};
      let count = 0;
      for (const key in value) {
        if (!Object.prototype.hasOwnProperty.call(value, key)) {
          continue;
        }
        if (count >= 50) {
          setProperty(result, TRUNCATED, "[more than 50 keys]");
          break;
        }
        const safeKey = truncate(key, 160);
        let item: unknown;
        try {
          const descriptor = Object.getOwnPropertyDescriptor(value, key);
          item = descriptor && "value" in descriptor ? descriptor.value : "[Getter]";
        } catch {
          item = "[Unreadable property]";
        }
        setProperty(result, safeKey, formatValue(item, depth + 1, seen));
        count += 1;
      }
      return result;
    } catch {
      return "[Uninspectable object]";
    } finally {
      seen.delete(value);
    }
  }

  function truncateBytes(value: string, maxChars: number, maxBytes: number): string {
    if (value.length <= maxChars && Buffer.byteLength(value, "utf8") <= maxBytes) {
      return value;
    }
    const maxBytesForText = Math.max(0, maxBytes - Buffer.byteLength(TRUNCATED, "utf8"));
    let low = 0;
    let high = Math.max(0, Math.min(value.length, maxChars - 14));
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (Buffer.byteLength(value.slice(0, middle), "utf8") <= maxBytesForText) {
        low = middle;
      } else {
        high = middle - 1;
      }
    }
    return value.slice(0, low) + TRUNCATED;
  }

  __fly_exp_0 = function formatBoundedLogData(value: unknown, options: { maxChars: number; maxBytes: number }): string {
    const args = Array.isArray(value) ? value : [];
    const seen = new WeakSet<object>();
    const formatted: unknown[] = [];
    const limit = Math.min(args.length, 16);
    for (let index = 0; index < limit; index += 1) {
      formatted.push(formatValue(args[index], 0, seen));
    }
    if (args.length > limit) {
      formatted[15] = "[" + (args.length - 16 + 1) + " more arguments]";
    }
    let text = "";
    try {
      text = formatted.length
        ? util.formatWithOptions(
            {
              colors: false,
              compact: true,
              customInspect: false,
              depth: 4,
              getters: false,
              maxArrayLength: 60,
              maxStringLength: MAX_STRING_LENGTH,
              breakLength: Infinity,
            },
            formatted[0],
            ...formatted.slice(1)
          )
        : "";
    } catch {
      text = "[unformattable log message]";
    }
    return truncateBytes(
      text.replace(/\0/g, "\\0").replace(/\r/g, "\\r").replace(/\n/g, "\\n"),
      options.maxChars,
      options.maxBytes
    );
  };
}
const __fly_api = {
  formatBoundedLogData: __fly_exp_0,
};
export default __fly_api;
