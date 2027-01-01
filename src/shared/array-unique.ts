/**
 * arrayUnique（shared 模块）。
 */

function arrayUnique<T>(value: readonly T[]): T[];
function arrayUnique<T, K extends keyof T>(value: readonly T[], index: K): T[];
function arrayUnique<T>(value: readonly T[], index?: keyof T | undefined): T[] {
  if (!index) {
    return [...new Set(value)];
  }
  const seen = new Set<unknown>();
  const items: T[] = [];
  for (const item of value) {
    const key = item[index];
    if (!seen.has(key)) {
      seen.add(key);
      items.push(item);
    }
  }
  return items;
}

let __fly_exp_0;
{
  __fly_exp_0 = arrayUnique;
}
const __fly_api = {
  arrayUnique: __fly_exp_0,
};
export default __fly_api;
