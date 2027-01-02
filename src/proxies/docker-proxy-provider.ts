import * as __fly_ext_0 from "zod";
/**
 * 代理提供商接口交互（抓取/归一化/校验/释放/任务查询）。
 *
 * 从 `proxies/docker-proxy-service` 抽出的提供商调用与记录归一化逻辑；通过上下文注入
 * config / axios / log / utils / AppError 与池容量常量，保持原错误码、归一化字段与校验
 * 顺序不变。服务类保留公开方法并委托到本模块。
 */
import __fly_assert_never_0 from "../shared/assert-never.js";
import type { ClockPort } from "@flymanager/contracts/types";
import type { AppErrorCode } from "@flymanager/contracts/error-codes";
import type { LoggerLike } from "@flymanager/contracts/types";
import type { ProxyRecord } from "@flymanager/contracts/types";
import type { ProxyServiceConfig } from "@flymanager/contracts/types";
import type { ProxyProtocol, ProxySourceType } from "@flymanager/contracts/types";
import type { ProxyTaskRecord } from "@flymanager/contracts/types";
import type { ProxyValidationRequest } from "@flymanager/contracts/types";
import type { ProxyValidationResult } from "@flymanager/contracts/error-codes";

/** 代理提供商 `/query` 返回的单个代理项。 */
interface ProxyProviderIp {
  proxy_ip?: unknown;
  deadline?: unknown;
  server?: unknown;
}

/** 代理提供商返回的数据体（`data.data`）。 */
interface ProxyProviderPayload {
  ips?: ProxyProviderIp[];
  task_id?: unknown;
  tasks?: unknown;
}

/** 代理提供商接口响应体。 */
interface ProxyProviderResponseData {
  code?: string;
  info?: string;
  message?: string;
  data?: ProxyProviderPayload;
}

/** axios 在本模块用到的面。 */
interface AxiosLike {
  get(url: string, config?: Record<string, unknown>): Promise<{ data: ProxyProviderResponseData }>;
}

/** `platform/global-config` 在本模块用到的面。 */
interface GlobalConfigModule {
  globalConfiguration: { config: { proxyService: ProxyServiceConfig } };
}

/** `security/secret-configured-log` 在本模块用到的面。 */
interface SecretConfiguredLogModule {
  safeErrorLogMetadata(value: unknown): unknown;
}

/** 池容量与响应字节上限（由服务模块注入，避免常量重复定义）。 */
interface ProxyProviderLimits {
  maxPoolRecords: number;
  maxQueryTasks: number;
  maxIpsPerTask: number;
  maxResponseBytes: number;
}

/** 提供商交互所需的上下文。 */
interface DockerProxyProviderContext {
  clock: ClockPort;
  config: GlobalConfigModule;
  axios: AxiosLike;
  log: { default: LoggerLike };
  utils: SecretConfiguredLogModule;
  AppError: new (code: AppErrorCode, message: string) => Error & { code: string };
  limits: ProxyProviderLimits;
}

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "./proxy-validator.js";
import __fly_dep_2 from "./proxy-id.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
{
  const AppError = __fly_dep_0.AppError;

  const proxyValidator = __fly_dep_1;
  const proxyId = __fly_dep_2;
  interface ZodSchemaLike {
    safeParse(input: unknown): { success: boolean };
    optional(): ZodSchemaLike;
    nullish(): ZodSchemaLike;
  }
  interface ZodObjectLike extends ZodSchemaLike {
    passthrough(): ZodObjectLike;
  }
  const zod = __fly_ext_0 as unknown as {
    z: {
      unknown(): ZodSchemaLike;
      object(shape: Record<string, ZodSchemaLike>): ZodObjectLike;
    };
  };
  const providerPayloadSchema = zod.z
    .object({
      ips: zod.z.unknown().optional(),
      task_id: zod.z.unknown().optional(),
    })
    .passthrough();
  const providerResponseSchema = zod.z
    .object({
      code: zod.z.unknown(),
      data: providerPayloadSchema.nullish(),
      info: zod.z.unknown().optional(),
      message: zod.z.unknown().optional(),
    })
    .passthrough();
  function clampInteger(rawValue: unknown, defaultValue: number, minValue: number, maxValue: number): number {
    const parsedValue = Number(rawValue);
    if (Number.isFinite(parsedValue)) {
      return Math.min(maxValue, Math.max(minValue, Math.floor(parsedValue)));
    } else {
      return defaultValue;
    }
  }
  function buildTaskId(rawTaskId: unknown, maxLength = 256): string {
    return String(rawTaskId || "")
      .trim()
      .slice(0, maxLength);
  }
  function buildProviderUrl(apiPath: string, queryParams: Record<string, unknown>): string {
    const url = new URL(apiPath, "https://longterm.proxy.qg.net");
    Object.entries(queryParams).forEach(([queryKey, queryValue]) => {
      if (queryValue != null && queryValue !== "") {
        url.searchParams.set(queryKey, String(queryValue));
      }
    });
    return url.toString();
  }
  class DockerProxyProvider {
    ctx: DockerProxyProviderContext;
    constructor(ctx: DockerProxyProviderContext) {
      this.ctx = ctx;
    }
    async fetchRecords(
      sourceType: ProxySourceType,
      fetchCount: number
    ): Promise<{ records: ProxyRecord[]; timestamp: number }> {
      const proxyConfigForFetch = this.ctx.config.globalConfiguration.config.proxyService;
      const providerConfig = sourceType === "pool" ? proxyConfigForFetch.pool.provider : proxyConfigForFetch.tunnel;
      const getUrl = buildProviderUrl("/get", {
        key: providerConfig.key,
        area: providerConfig.area,
        isp: providerConfig.isp,
        num: fetchCount,
      });
      const providerResponse = await this.ctx.axios.get(getUrl, {
        timeout: 5000,
        maxContentLength: this.ctx.limits.maxResponseBytes,
        maxBodyLength: this.ctx.limits.maxResponseBytes,
      });
      if (!(providerResponse == null ? undefined : providerResponse.data)) {
        throw new this.ctx.AppError("PROXY_PROVIDER_EMPTY_RESPONSE", "Empty response");
      }
      if (!providerResponseSchema.safeParse(providerResponse.data).success) {
        throw new this.ctx.AppError("PROXY_PROVIDER_RESPONSE_INVALID", "Invalid proxy provider response");
      }
      if (providerResponse.data.code !== "SUCCESS") {
        throw new this.ctx.AppError(
          "PROXY_PROVIDER_ERROR",
          providerResponse.data?.info ||
            providerResponse.data?.message ||
            String(providerResponse.data.code || "Proxy provider error")
        );
      }
      const providerPayload = providerResponse.data.data;
      const providerIps = providerPayload == null ? undefined : providerPayload.ips;
      const ipList: ProxyProviderIp[] = Array.isArray(providerIps)
        ? providerIps.slice(0, this.ctx.limits.maxPoolRecords)
        : [];
      const taskId = buildTaskId(providerPayload == null ? undefined : providerPayload.task_id, 128) || undefined;
      const timestamp = this.ctx.clock.now();
      const newRecords: ProxyRecord[] = [];
      ipList.forEach((item3) => {
        const taskId2 = buildTaskId(item3 == null ? undefined : item3.server);
        if (!taskId2) {
          return;
        }
        const deadlineMs = item3.deadline ? Date.parse(String(item3.deadline)) : undefined;
        newRecords.push({
          id: proxyId.asProxyId(taskId2 + "_" + timestamp),
          server: taskId2,
          proxyIp: buildTaskId(item3.proxy_ip) || undefined,
          deadline: deadlineMs && Number.isFinite(deadlineMs) ? deadlineMs : undefined,
          expiresAt: deadlineMs && Number.isFinite(deadlineMs) ? deadlineMs : undefined,
          fetchedAt: timestamp,
          taskId: taskId,
          assignedInstances: [],
          consecutiveFailures: 0,
          status: "available",
          createdAt: timestamp,
        });
      });
      if (newRecords.length === 0) {
        throw new this.ctx.AppError("PROXY_PROVIDER_NO_IPS", "No proxy IPs returned");
      }
      return { records: newRecords, timestamp: timestamp };
    }
    async validateRecords(recordList: ProxyRecord[], validationMode: ProxySourceType): Promise<ProxyRecord[]> {
      const validRecords: ProxyRecord[] = [];
      for (const item4 of recordList) {
        const item5 = await this.validateRecord(item4, validationMode);
        if (item5.ok) {
          validRecords.push(item4);
        } else {
          item4.status = "failed";
          item4.consecutiveFailures += 1;
          item4.lastError = item5.reason || "代理可用性检测失败";
          this.ctx.log.default.warn(
            "[Proxy] validation failed for " + (item4.proxyIp || item4.server) + ": " + item4.lastError
          );
        }
      }
      return validRecords;
    }
    async validateRecord(poolRecord: ProxyRecord, recordMode: ProxySourceType): Promise<ProxyValidationResult> {
      const proxyServiceConfig = this.ctx.config.globalConfiguration.config.proxyService;
      let protocol: ProxyProtocol;
      let username: string;
      let password: string;
      switch (recordMode) {
        case "tunnel":
          protocol = proxyServiceConfig.tunnel?.protocol || proxyServiceConfig.pool?.provider?.protocol || "http";
          username = proxyServiceConfig.tunnel?.key || "";
          password = proxyServiceConfig.tunnel?.password || "";
          break;
        case "pool":
          protocol = proxyServiceConfig.pool?.provider?.protocol || "http";
          username = proxyServiceConfig.pool?.provider?.key || "";
          password = "";
          break;
        default:
          return __fly_assert_never_0.assertNever(recordMode);
      }
      const validationResult = await proxyValidator.validate({
        proxyId: poolRecord.id,
        server: poolRecord.server,
        protocol: protocol,
        username: username,
        password: password,
        testUrl: process.env.FLYMANAGER_PROXY_VALIDATION_URL || "https://sw.glax.top/api/fangtian.php",
        timeoutMs: 8000,
      });
      poolRecord.lastCheckedAt = this.ctx.clock.now();
      switch (validationResult.ok) {
        case true:
          poolRecord.status = "available";
          poolRecord.consecutiveFailures = 0;
          poolRecord.lastSuccessAt = poolRecord.lastCheckedAt;
          poolRecord.lastError = undefined;
          break;
        case false:
          break;
        default:
          __fly_assert_never_0.assertNever(validationResult);
      }
      return validationResult;
    }
    async releaseRecords(releasedRecords: ProxyRecord[]): Promise<void> {
      if (!releasedRecords.length) {
        return;
      }
      const releaseConfig = this.ctx.config.globalConfiguration.config.proxyService;
      const providerEndpoint =
        releaseConfig.mode === "pool"
          ? releaseConfig.pool.provider
          : releaseConfig.tunnel || releaseConfig.pool.provider || releaseConfig.tunnel;
      if (!(providerEndpoint == null ? undefined : providerEndpoint.key)) {
        return;
      }
      const releasedIps = releasedRecords
        .map((item16) => {
          let server3;
          return ((server3 = item16.server) === null || server3 === undefined ? undefined : server3.split(":"))?.[0];
        })
        .filter(Boolean);
      if (!releasedIps.length) {
        return;
      }
      const deleteUrl = buildProviderUrl("/delete", {
        key: providerEndpoint.key,
        ip: releasedIps.join(","),
      });
      try {
        await this.ctx.axios.get(deleteUrl, {
          timeout: 5000,
          maxContentLength: this.ctx.limits.maxResponseBytes,
          maxBodyLength: this.ctx.limits.maxResponseBytes,
        });
      } catch (err7) {
        this.ctx.log.default.warn("[Proxy] release API call failed:", (0, this.ctx.utils.safeErrorLogMetadata)(err7));
      }
    }
    async queryTasks(kindKey: string): Promise<ProxyTaskRecord[]> {
      const queryUrl = buildProviderUrl("/query", {
        key: kindKey,
      });
      const tasksResponse = await this.ctx.axios.get(queryUrl, {
        timeout: 5000,
        maxContentLength: this.ctx.limits.maxResponseBytes,
        maxBodyLength: this.ctx.limits.maxResponseBytes,
      });
      if ((tasksResponse == null ? undefined : tasksResponse.data)?.code !== "SUCCESS") {
        throw new AppError("DOCKER_PROXY_PROVIDER_ERROR", String(tasksResponse.data?.code ?? ""));
      }
      const taskList = (tasksResponse == null ? undefined : tasksResponse.data)?.data?.tasks;
      return (Array.isArray(taskList) ? taskList : [])
        .slice(0, this.ctx.limits.maxQueryTasks)
        .map((item21: { task_id?: unknown; ips?: Array<{ deadline?: string; server?: unknown }> }) => {
          const taskIps = Array.isArray(item21.ips) ? item21.ips : [];
          return {
            taskId: buildTaskId(item21 == null ? undefined : item21.task_id, 128),
            ips: taskIps
              .slice(0, this.ctx.limits.maxIpsPerTask)
              .map((item22) => buildTaskId(item22 == null ? undefined : item22.server))
              .filter(Boolean),
            deadline: taskIps[0]?.deadline ? Date.parse(taskIps[0].deadline) : undefined,
          };
        })
        .filter((item23) => item23.taskId);
    }
  }
  __fly_exp_0 = DockerProxyProvider;
  __fly_exp_1 = function (validatorFn?: (request: ProxyValidationRequest) => Promise<ProxyValidationResult>): void {
    proxyValidator.setProxyValidatorForTests(validatorFn);
  };
  __fly_exp_2 = clampInteger;
  __fly_exp_3 = buildTaskId;
}
const __fly_api = {
  DockerProxyProvider: __fly_exp_0,
  setProxyValidatorForTests: __fly_exp_1,
  clampInteger: __fly_exp_2,
  buildTaskId: __fly_exp_3,
};
export default __fly_api;
