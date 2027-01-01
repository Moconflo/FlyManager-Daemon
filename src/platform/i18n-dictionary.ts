import * as __fly_ext_0 from "zod";
/**
 * 中文词典数据（platform 模块）。
 *
 * 词典正文已拆出为同目录 `i18n-dictionary.json`（数据/逻辑分离，便于审校与增量维护）；
 * 模块以 ESM 语义导出默认字典，供 `platform/i18next-translate` 初始化 i18next。
 */
import dictionary from "./i18n-dictionary.json" with { type: "json" };

import __fly_dep_0 from "../shared/app-error.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;
  interface ZodRecordLike {
    safeParse(input: unknown): { success: boolean; data?: Record<string, string> };
  }
  const zod = __fly_ext_0 as unknown as {
    z: {
      string(): unknown;
      record(keyType: unknown, valueType: unknown): ZodRecordLike;
    };
  };
  const parsedDictionary = zod.z.record(zod.z.string(), zod.z.string()).safeParse(dictionary);
  if (!parsedDictionary.success || !parsedDictionary.data) {
    throw new AppError("I18N_DICTIONARY_ERROR", "Invalid i18n dictionary: expected a string-to-string object");
  }
  __fly_exp_0 = parsedDictionary.data;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
