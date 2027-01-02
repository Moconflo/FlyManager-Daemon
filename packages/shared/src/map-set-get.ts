/**
 * 静态 Map 存储（set/get/del）（shared 模块）。
 */

class Mod8670 {
  static map = new Map<unknown, unknown>();

  static set(key: unknown, value: unknown): void {
    this.map.set(key, value);
  }

  static get<T = unknown>(key: unknown, fallback: T): unknown {
    if (this.map.has(key)) return this.map.get(key);
    return fallback;
  }

  static del(key: unknown): boolean {
    return this.map.delete(key);
  }
}

let __fly_exp_0;
{
  __fly_exp_0 = Mod8670;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
