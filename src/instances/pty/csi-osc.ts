/**
 * 终端行起始检测与格式化（instances 模块）。
 */

const ESC = "\u001b";
const BEL = "\u0007";

function getTerminalLineStartAfterText(items: string, initial = true): boolean {
  let result = initial;
  for (let index = 0; index < items.length; index += 1) {
    const char = items[index];
    if (char === ESC) {
      const next = items[index + 1];
      if (next === "[") {
        for (index += 2; index < items.length && !/[@-~]/.test(items[index]!);) {
          index += 1;
        }
        continue;
      }
      if (next === "]") {
        for (index += 2; index < items.length && items[index] !== BEL;) {
          if (items[index] === ESC && items[index + 1] === "\\") {
            index += 1;
            break;
          }
          index += 1;
        }
        continue;
      }
      if (next) {
        index += 1;
      }
      continue;
    }
    result = char === "\r" || char === "\n";
  }
  return result;
}

function formatTerminalLine(count: string | number, text: string, firstLine = true): string {
  return (firstLine ? "" : "\r\n") + "[" + count + "] " + text + "\r\n";
}

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = getTerminalLineStartAfterText;
  __fly_exp_1 = formatTerminalLine;
}
const __fly_api = {
  getTerminalLineStartAfterText: __fly_exp_0,
  formatTerminalLine: __fly_exp_1,
};
export default __fly_api;
