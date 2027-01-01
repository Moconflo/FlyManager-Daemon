/**
 * 值转换与实体参数归一化工具（shared 模块）。
 */

function isEmpty(value: unknown): value is null | undefined {
  return value == null;
}

function toText(value: unknown): string | null {
  return isEmpty(value) ? null : String(value);
}

function toNumber(value: unknown): number | null {
  return isEmpty(value) || isNaN(Number(value)) ? null : Number(value);
}

function toBoolean(value: unknown): boolean | null {
  return isEmpty(value) ? null : Boolean(value);
}

function supposeValue<T>(value: T | null | undefined, fallback: T): T {
  return isEmpty(value) ? fallback : value;
}

type Converter = NumberConstructor | StringConstructor | BooleanConstructor | ((value: unknown) => unknown);

import __fly_dep_0 from "./type-guards.js";
import __fly_dep_1 from "./app-error.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
{
  const asFunction = __fly_dep_0.asFunction;
  const AppError = __fly_dep_1.AppError;

  function configureEntityParams(target: object, source: object, index: string, callback?: Converter): void {
    const targetRecord = target as Record<string, unknown>;
    const sourceRecord = source as Record<string, unknown>;
    const current = sourceRecord[index] ?? null;
    const value = targetRecord[index] ?? current;
    if (callback !== Number) {
      if (callback !== String) {
        if (callback !== Boolean) {
          const custom = asFunction(callback);
          targetRecord[index] = custom ? custom(value) : value;
        } else {
          targetRecord[index] = value != null && Boolean(value);
        }
      } else {
        targetRecord[index] = value == null ? null : String(value);
      }
    } else if (value !== "" && value != null) {
      if (isNaN(Number(value))) {
        throw new AppError(
          "IS_EMPTY_TO_ERROR",
          "ConfigureEntityParams Error: Expected type to be Number, but got " + typeof value
        );
      }
      targetRecord[index] = Number(value);
    } else {
      targetRecord[index] = null;
    }
  }

  __fly_exp_0 = isEmpty;
  __fly_exp_1 = toText;
  __fly_exp_2 = toNumber;
  __fly_exp_3 = toBoolean;
  __fly_exp_4 = supposeValue;
  __fly_exp_5 = configureEntityParams;
}
const __fly_api = {
  isEmpty: __fly_exp_0,
  toText: __fly_exp_1,
  toNumber: __fly_exp_2,
  toBoolean: __fly_exp_3,
  supposeValue: __fly_exp_4,
  configureEntityParams: __fly_exp_5,
};
export default __fly_api;
