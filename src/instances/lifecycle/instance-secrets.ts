/**
 * 实例配置敏感字段的密封/解封与落盘（PQC）。
 *
 * 从 `instances/lifecycle/instance-base` 抽出的安全字段处理；对外仍由 instance-base 转发导出。
 */
import type { InstanceConfig } from "@flymanager/contracts/types";

interface StorageLike {
  store(collection: string, key: string, value: unknown): void;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../platform/subsystem-new.js";
import __fly_dep_2 from "../../security/pqc-crypto.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
{
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const asRecord = __fly_dep_0.asRecord;
  const cloneJson = __fly_dep_0.cloneJson;

  const storageModule = __fly_dep_1;
  const storage = storageModule.default as StorageLike;
  const pqc = __fly_dep_2;

  // 实例配置中的敏感字段名（大小写不敏感）：落盘前用 PQC 静态封装，读取时还原明文。
  const SENSITIVE_CONFIG_KEY_PATTERN = /password|secret|token|apiKey|privateKey|accessKey/i;
  function instanceSecretContext(instanceUuid: string, fieldPath: string): string {
    return "instance-config:" + String(instanceUuid) + ":" + fieldPath;
  }
  // 递归对象/数组：键名命中敏感规则且值为非空字符串时执行 transform（seal/unseal）。
  // 敏感键下的数组元素继承敏感标记，避免密码/令牌列表这类敏感值被漏掉。
  function isInstanceConfigShape(value: unknown): value is InstanceConfig {
    return typeof value === "object" && value !== null;
  }
  function transformInstanceSecretFields(
    value: unknown,
    fieldPath: string,
    instanceUuid: string,
    unseal: boolean,
    sensitive: boolean
  ): unknown {
    if (typeof value === "string") {
      if (!sensitive || value === "") {
        return value;
      }
      const context = instanceSecretContext(instanceUuid, fieldPath);
      if (pqc.isSealed(value)) {
        return unseal ? pqc.openField(value, context) : value;
      }
      return unseal ? value : pqc.sealField(value, context);
    }
    if (Array.isArray(value)) {
      const array = asUnknownArray(value);
      for (let index = 0; index < array.length; index += 1) {
        array[index] = transformInstanceSecretFields(
          array[index],
          fieldPath + "[" + index + "]",
          instanceUuid,
          unseal,
          sensitive
        );
      }
      return array;
    }
    if (value && typeof value === "object") {
      const record = asRecord(value);
      for (const key of Object.keys(record)) {
        record[key] = transformInstanceSecretFields(
          record[key],
          fieldPath ? fieldPath + "." + key : key,
          instanceUuid,
          unseal,
          SENSITIVE_CONFIG_KEY_PATTERN.test(key)
        );
      }
      return record;
    }
    return value;
  }
  // 返回密封副本：内存中的 this.config 保持明文，避免 RCON/代理等功能读到密文。
  const sealInstanceConfigSecrets = function (config: InstanceConfig, instanceUuid: string): InstanceConfig {
    if (!config || typeof config !== "object") {
      return config;
    }
    const cloned = cloneJson<unknown>(config);
    const transformed = transformInstanceSecretFields(cloned, "", instanceUuid, false, false);
    return isInstanceConfigShape(transformed) ? transformed : config;
  };
  __fly_exp_0 = sealInstanceConfigSecrets;
  // 原地解封（保留 load() 产出的配置类原型）：旧明文/空值原样通过。
  __fly_exp_1 = function (config: InstanceConfig, instanceUuid: string): InstanceConfig {
    if (config && typeof config === "object") {
      transformInstanceSecretFields(config, "", instanceUuid, true, false);
    }
    return config;
  };
  // InstanceConfig 的统一写入入口：所有落盘路径都先密封敏感字段。
  __fly_exp_2 = function (instanceUuid: string, config: InstanceConfig): void {
    storage.store("InstanceConfig", instanceUuid, sealInstanceConfigSecrets(config, instanceUuid));
  };
}
const __fly_api = {
  sealInstanceConfigSecrets: __fly_exp_0,
  openInstanceConfigSecrets: __fly_exp_1,
  storeInstanceConfig: __fly_exp_2,
};
export default __fly_api;
