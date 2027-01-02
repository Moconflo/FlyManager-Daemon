/**
 * 运行时类型守卫与安全取值（shared 模块）。
 *
 * 用于替代业务代码中大量 `as Record<string, unknown>` / `as unknown[]` /
 * `JSON.parse(...) as ...` 手写断言：通过 `typeof`/`Array.isArray`/`in` 等运行时检查收窄类型。
 * 边界语义：形状不符时返回空对象/空数组（与既有 `... as Record` 后的防御写法一致）。
 */

import type * as NodeHttpType from "node:http";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
let __fly_exp_9;
let __fly_exp_10;
let __fly_exp_11;
let __fly_exp_12;
let __fly_exp_13;
let __fly_exp_14;
let __fly_exp_15;
let __fly_exp_16;
{
  function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) && value.every((item) => typeof item === "string");
  }
  function isStringTupleArray(value: unknown): value is Array<[string, string]> {
    return (
      Array.isArray(value) &&
      value.every(
        (item) => Array.isArray(item) && item.length === 2 && typeof item[0] === "string" && typeof item[1] === "string"
      )
    );
  }
  function parseJsonUnknown(text: string): unknown {
    // JSON.parse 返回 any；在集中边界 helper 内显式收窄为 unknown（唯一不可避免的边界断言）。
    return JSON.parse(text) as unknown;
  }

  __fly_exp_0 = isRecord;
  __fly_exp_1 = function asRecord(value: unknown): Record<string, unknown> {
    return isRecord(value) ? value : {};
  };
  function isUnknownArray(value: unknown): value is unknown[] {
    return Array.isArray(value);
  }
  __fly_exp_2 = isUnknownArray;
  __fly_exp_3 = function asUnknownArray(value: unknown): unknown[] {
    return isUnknownArray(value) ? value : [];
  };
  __fly_exp_4 = isStringArray;
  __fly_exp_5 = function asStringArray(value: unknown): string[] {
    return isStringArray(value) ? value : [];
  };
  __fly_exp_6 = isStringTupleArray;
  __fly_exp_7 = function asStringTupleArray(value: unknown): Array<[string, string]> {
    return isStringTupleArray(value) ? value : [];
  };
  __fly_exp_8 = function asString(value: unknown): string | undefined {
    return typeof value === "string" ? value : undefined;
  };
  /** Node SDK 边界：把运行时校验过的 lookup 适配为 AgentOptions（SDK 类型无法在业务侧精确表达）。 */
  __fly_exp_9 = function asAgentOptions(lookup: unknown): NodeHttpType.AgentOptions {
    return { lookup: lookup as NodeHttpType.AgentOptions["lookup"] };
  };
  /** Node SDK 边界：kill 信号的字符串入参（历史行为直接透传；非标准信号由 Node 报错）。 */
  __fly_exp_10 = function asSignals(value: unknown): NodeJS.Signals {
    return value as NodeJS.Signals;
  };
  function isFunction(value: unknown): value is (...args: unknown[]) => unknown {
    return typeof value === "function";
  }
  __fly_exp_11 = isFunction;
  __fly_exp_12 = function asFunction(value: unknown): ((...args: unknown[]) => unknown) | undefined {
    return isFunction(value) ? value : undefined;
  };
  __fly_exp_13 = parseJsonUnknown;
  /** 无原型空记录（集中边界：Object.create(null) 的 any 返回值在此收窄）。 */
  __fly_exp_14 = function nullRecord<T>(): Record<string, T> {
    return Object.create(null) as Record<string, T>;
  };
  /** 深拷贝 JSON 兼容数据；返回值类型由调用点指定（集中边界，唯一泛型断言）。 */
  __fly_exp_15 = function cloneJson<T>(value: T): T {
    return parseJsonUnknown(JSON.stringify(value)) as T;
  };
  __fly_exp_16 = function parseJsonRecord(text: string): Record<string, unknown> {
    const parsed = parseJsonUnknown(text);
    return isRecord(parsed) ? parsed : {};
  };
}
const __fly_api = {
  isRecord: __fly_exp_0,
  asRecord: __fly_exp_1,
  isUnknownArray: __fly_exp_2,
  asUnknownArray: __fly_exp_3,
  isStringArray: __fly_exp_4,
  asStringArray: __fly_exp_5,
  isStringTupleArray: __fly_exp_6,
  asStringTupleArray: __fly_exp_7,
  asString: __fly_exp_8,
  asAgentOptions: __fly_exp_9,
  asSignals: __fly_exp_10,
  isFunction: __fly_exp_11,
  asFunction: __fly_exp_12,
  parseJsonUnknown: __fly_exp_13,
  nullRecord: __fly_exp_14,
  cloneJson: __fly_exp_15,
  parseJsonRecord: __fly_exp_16,
};
export default __fly_api;
