/**
 * 文件系统适配器：把 fs-extra 归一化为可动态替换的默认 API。
 *
 * 采用 Proxy 延迟读取 fs-extra 成员，既保持与 fs-extra 相同的调用面，
 * 也让测试对 fs-extra 方法的 spy / require.cache 替身继续生效。
 */
import fsExtra from "fs-extra";

const __fly_api = new Proxy(fsExtra, {
  get(target, property, receiver) {
    const value: unknown = Reflect.get(target, property, receiver);
    return value;
  },
});
export default __fly_api;
