/**
 * commandStringToArray（shell 风格切分，支持双引号）（shared 模块）。
 */

import __fly_dep_0 from "./app-error.js";
import __fly_dep_1 from "../platform/i18next-translate.js";
let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  const i18n = __fly_dep_1;

  function commandStringToArray(input: string): string[] {
    const items: string[] = [];
    let index = 0;
    const length = input.length;
    const findClosingQuote = (from: number): number => {
      for (let cursor = from + 1; cursor < length; cursor += 1) {
        if (input[cursor] === '"') return cursor;
      }
      throw new AppError("COMMAND_STRING_TO_ERROR", i18n.$t("TXT_CODE_command.quotes"));
    };
    while (index < length) {
      while (input[index] === " ") index += 1;
      if (index >= length) break;
      const start = index;
      while (index < length && input[index] !== " ") {
        if (input[index] === '"') index = findClosingQuote(index);
        index += 1;
      }
      const token = input.slice(start, index);
      items.push(token[0] === '"' && token[token.length - 1] === '"' ? token.slice(1, -1) : token);
    }
    return items;
  }

  __fly_exp_0 = commandStringToArray;
}
const __fly_api = {
  commandStringToArray: __fly_exp_0,
};
export default __fly_api;
