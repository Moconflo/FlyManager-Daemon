/**
 * 共享 StorageSubsystem 单例（platform 模块）。
 */

import __fly_dep_0 from "./text-storage.js";
let __fly_exp_0;
let __fly_exp_1;
{
  const storage = __fly_dep_0;
  type StorageInstance = InstanceType<typeof storage.default>;
  __fly_exp_0 = storage.default;
  __fly_exp_1 = (): StorageInstance => new storage.default();
}
const __fly_api = {
  StorageSubsystem: __fly_exp_0,
  createStorageSubsystem: __fly_exp_1,
  // StorageSubsystem 无实例状态；default 每次读取返回独立包装，避免模块级单例被共享。
  get default() {
    return __fly_exp_1();
  },
};
export default __fly_api;
