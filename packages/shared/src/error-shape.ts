/**
 * 普通错误对象形状提取（`code` / `statusCode`）：用于替代业务代码中大量
 * `(err as { code?: string }).code` 断言，保持原始错误消息与 `AppError` 语义不变。
 */

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = function rawErrorCode(value: unknown): string | number | undefined {
    if (value == null || typeof value !== "object" || !("code" in value)) return undefined;
    const code = value.code;
    return typeof code === "string" || typeof code === "number" ? code : undefined;
  };
  __fly_exp_1 = function rawStatusCode(value: unknown): number | undefined {
    if (value == null || typeof value !== "object" || !("statusCode" in value)) return undefined;
    const status = value.statusCode;
    return typeof status === "number" ? status : undefined;
  };
}
const __fly_api = {
  rawErrorCode: __fly_exp_0,
  rawStatusCode: __fly_exp_1,
};
export default __fly_api;
