/**
 * 统一错误类型与错误码（AppError）。
 *
 * 面向边界的错误分类试点：错误码用于程序判定/日志聚合，message 仍保持原有可读文本
 * （不改变既有客户端错误消息与 `Error` 字符串形态）。`name` 保持 "Error"，`toString()`
 * 与普通 Error 一致，调用方按 `code` 区分错误类别。
 */
import type { AppErrorCode } from "@flymanager/contracts/error-codes";
import type { ErrorCode } from "@flymanager/contracts/error-codes";

import __fly_dep_0 from "./runtime-metrics.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const runtimeMetrics = __fly_dep_0;
  class AppError extends Error {
    code: ErrorCode;
    details: Record<string, unknown> | undefined;

    constructor(code: AppErrorCode, message: string, details?: Record<string, unknown>) {
      super(message);
      this.code = code;
      this.details = details;
      runtimeMetrics.recordErrorCode(code);
    }
  }
  __fly_exp_0 = AppError;
  __fly_exp_1 = function isAppError(value: unknown): boolean {
    return value instanceof AppError;
  };
  __fly_exp_2 = function errorCodeOf(value: unknown): ErrorCode | undefined {
    return value instanceof AppError ? value.code : undefined;
  };
  __fly_exp_3 = function errorMessage(value: unknown): string | undefined {
    if (value == null) return undefined;
    if (value instanceof Error) return value.message;
    if (typeof value === "object" && "message" in value) {
      const message = value.message;
      return typeof message === "string" ? message : message == null ? undefined : String(message);
    }
    return undefined;
  };
}
const __fly_api = {
  AppError: __fly_exp_0,
  isAppError: __fly_exp_1,
  errorCodeOf: __fly_exp_2,
  errorMessage: __fly_exp_3,
};
export default __fly_api;
