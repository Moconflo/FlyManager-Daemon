import __fly_ext_0 from "i18next";
/**
 * i18next 初始化与 $t 导出（platform 模块）。
 */

import type { I18nextModule } from "../module-shapes.js";

import __fly_dep_0 from "./i18n-dictionary.js";

let __fly_exp_0;
let __fly_exp_1: (key: string, options?: Record<string, unknown>) => string;
{
  interface DictModule {
    default?: Record<string, unknown>;
  }
  const i18next = __fly_ext_0 as unknown as I18nextModule & { language?: string };
  const dictModule = __fly_dep_0;
  const i18n = dictModule as {
    default: NonNullable<DictModule["default"]>;
  };

  void i18next.init({
    interpolation: {
      escapeValue: false,
    },
    lng: "zh_cn",
    fallbackLng: "zh_cn",
    resources: {
      zh_cn: {
        translation: i18n.default,
      },
    },
  });

  __fly_exp_0 = i18next;
  __fly_exp_1 = i18next.t as unknown as (key: string, options?: Record<string, unknown>) => string;
}
const __fly_api = {
  i18next: __fly_exp_0,
  $t: __fly_exp_1,
};
export default __fly_api;
