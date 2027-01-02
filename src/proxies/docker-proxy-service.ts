import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import __fly_assert_never_0 from "../shared/assert-never.js";
import type { ClockPort, HttpClientPort } from "@flymanager/contracts/types";
import type { InstanceConfig } from "@flymanager/contracts/types";
import type { ProxyId } from "@flymanager/contracts/brand-types";
import type { ProxyRecord } from "@flymanager/contracts/types";
import type { ProxyRecordStatus } from "@flymanager/contracts/types";
import type { ProxyServiceStats } from "@flymanager/contracts/types";
import type { ProxySourceType } from "@flymanager/contracts/types";
import type { ProxyTaskRecord } from "@flymanager/contracts/types";
import type { ProxyValidationRequest } from "@flymanager/contracts/types";
import type { ProxyValidationResult } from "@flymanager/contracts/error-codes";

/** 对外状态里的记录快照（面板展示用，字段与内部记录不同）。 */
interface ProxyStatusRecord {
  proxyId: ProxyId;
  fetchedAt: number;
  expiresAt: number | undefined;
  lastSuccessAt: number | undefined;
  lastCheckedAt: number | undefined;
  consecutiveFailures: number;
  status: ProxyRecordStatus;
  assignedInstances: string[];
  lastError: string | undefined;
}

/** 本模块 status 额外携带记录快照（供面板展示）。 */
interface ProxyServiceStatus extends ProxyServiceStats {
  records: ProxyStatusRecord[];
}

/** 代理服务消费方（Instance）在本模块用到的成员。 */
interface ProxyConsumerInstance {
  instanceUuid: string;
  config: InstanceConfig;
  once(event: string, listener: () => void): void;
}

/** 下发给实例进程的代理连接参数。 */
interface ProxyConnectOptions {
  url: string;
  protocol: string;
  noProxy: string;
  credentials?: { username: string; password: string };
}

/** `proxies/docker-proxy-provider` 在本模块用到的面。 */
interface DockerProxyProviderLike {
  fetchRecords(sourceType: ProxySourceType, fetchCount: number): Promise<{ records: ProxyRecord[]; timestamp: number }>;
  validateRecords(recordList: ProxyRecord[], validationMode: ProxySourceType): Promise<ProxyRecord[]>;
  validateRecord(poolRecord: ProxyRecord, recordMode: ProxySourceType): Promise<ProxyValidationResult>;
  releaseRecords(releasedRecords: ProxyRecord[]): Promise<void>;
  queryTasks(kindKey: string): Promise<ProxyTaskRecord[]>;
}

import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "./docker-proxy-provider.js";
import __fly_dep_3 from "../platform/log4js-max-log.js";
import __fly_dep_4 from "../security/secret-configured-log.js";
import __fly_dep_5 from "../containers/tenant-proxy-credentials.js";
import __fly_dep_6 from "./proxy-id.js";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
{
  const errorMessageModule = __fly_dep_0;
  const errorMessage = errorMessageModule.errorMessage;
  const AppError = errorMessageModule.AppError;
  __fly_exp_0 = __fly_exp_1 = __fly_exp_2 = undefined;
  const providerModule = __fly_dep_1;
  type ProviderContext = ConstructorParameters<typeof providerModule.DockerProxyProvider>[0];
  type ProviderHttpData = Awaited<ReturnType<ProviderContext["axios"]["get"]>>["data"];
  const log = __fly_dep_3;
  const utils = __fly_dep_4;
  const docker = __fly_dep_5;
  const proxyId = __fly_dep_6;
  __fly_exp_2 = docker.TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE;
  const MAX_PROXY_POOL_RECORDS = 200;
  const MAX_PROXY_QUERY_TASKS = 200;
  const MAX_PROXY_IPS_PER_TASK = 200;
  const MAX_PROXY_API_RESPONSE_BYTES = 1048576;
  __fly_exp_3 = MAX_PROXY_POOL_RECORDS;
  __fly_exp_4 = MAX_PROXY_QUERY_TASKS;
  __fly_exp_5 = MAX_PROXY_IPS_PER_TASK;
  __fly_exp_6 = MAX_PROXY_API_RESPONSE_BYTES;
  const clampInteger = providerModule.clampInteger;
  const buildTaskId = providerModule.buildTaskId;
  __fly_exp_1 = function (validatorFn?: (request: ProxyValidationRequest) => Promise<ProxyValidationResult>): void {
    providerModule.setProxyValidatorForTests(validatorFn);
  };
  class DockerProxyService {
    /** 当前代理池记录。 */
    pool: ProxyRecord[];
    /** 实例 UUID -> 已分配记录。 */
    assigned: Map<string, ProxyRecord>;
    /** 已记录过失败的 error 对象集合（去重）。 */
    recordedFailures: WeakSet<object>;
    /** 池刷新/隧道定时器。 */
    timers: ReturnType<typeof setInterval>[];
    /** 对外状态快照。 */
    status: ProxyServiceStatus;
    /** 任务查询缓存。 */
    queryCache: { lastUpdate: number; tasks: ProxyTaskRecord[] };
    /** 进行中的池请求（并发去重）。 */
    poolFetchPromise: Promise<void> | null;
    /** 提供商接口交互（抓取/校验/释放/任务查询）。 */
    provider: DockerProxyProviderLike;
    globalConfiguration: GlobalConfigurationInstance;
    clock: ClockPort;

    constructor(
      globalConfiguration: GlobalConfigurationInstance,
      httpClient: HttpClientPort,
      clock: ClockPort = __fly_clock_0
    ) {
      this.globalConfiguration = globalConfiguration;
      this.clock = clock;
      this.pool = [];
      this.assigned = new Map();
      this.recordedFailures = new WeakSet();
      this.timers = [];
      this.status = {
        failures: 0,
        available: 0,
        assigned: 0,
        total: 0,
        mode: "disabled",
        poolState: "ok",
        lastFetchedAt: undefined,
        lastError: undefined,
        firstFailureAt: undefined,
        lastFailure: undefined,
        records: [],
        tasks: [],
        lastQueryAt: 0,
      };
      this.queryCache = {
        lastUpdate: 0,
        tasks: [],
      };
      this.poolFetchPromise = null;
      this.provider = new providerModule.DockerProxyProvider({
        config: { globalConfiguration: this.globalConfiguration },
        axios: {
          get: async (url: string, config?: Record<string, unknown>) => {
            const response = await httpClient.get(url, config);
            return { data: response.data as ProviderHttpData };
          },
        },
        log,
        utils,
        clock: this.clock,
        AppError,
        limits: {
          maxPoolRecords: MAX_PROXY_POOL_RECORDS,
          maxQueryTasks: MAX_PROXY_QUERY_TASKS,
          maxIpsPerTask: MAX_PROXY_IPS_PER_TASK,
          maxResponseBytes: MAX_PROXY_API_RESPONSE_BYTES,
        },
      });
    }
    init() {
      this.rebuild();
    }
    rebuild() {
      let unref;
      let unref2;
      this.clearTimers();
      this.cleanupExpired();
      this.status.mode = this.currentMode();
      const proxyService = this.globalConfiguration.config.proxyService;
      const poolState = this.configuredPoolState();
      if (poolState !== "ok") {
        this.pool.forEach((item) => {
          if (!item.assignedTo) {
            if (item.status === "available") {
              item.status = "quarantined";
              item.lastError = this.configuredRefreshFailureMessage();
              item.lastCheckedAt = this.clock.now();
            }
          }
        });
        this.status.poolState = poolState;
        this.status.lastError = this.configuredRefreshFailureMessage();
      }
      if (proxyService.mode === "pool") {
        const refreshIntervalSec = Math.max(5, Number(proxyService.pool.refreshIntervalSeconds || 30));
        const refreshTimer = setInterval(() => {
          this.ensurePool().catch((err3) => {
            log.default.warn("[Proxy] ensurePool failed:", (0, utils.safeErrorLogMetadata)(err3));
          });
        }, refreshIntervalSec * 1000);
        if ((unref = refreshTimer.unref) !== null && unref !== undefined) {
          unref.call(refreshTimer);
        }
        this.timers.push(refreshTimer);
      } else if (proxyService.mode === "tunnel") {
        const tunnelIntervalSec = Math.max(30, Number(proxyService.tunnel.minLiveSeconds || 60));
        const tunnelTimer = setInterval(() => {
          this.cleanupExpired();
        }, tunnelIntervalSec * 1000);
        if ((unref2 = tunnelTimer.unref) !== null && unref2 !== undefined) {
          unref2.call(tunnelTimer);
        }
        this.timers.push(tunnelTimer);
      }
      this.refreshStatus();
    }
    currentMode() {
      return this.globalConfiguration.config.proxyService?.mode || "disabled";
    }
    configuredPoolState() {
      const mode = this.currentMode();
      switch (mode) {
        case "tunnel":
          return "ok";
        case "disabled":
        case "pool":
          break;
        default:
          return __fly_assert_never_0.assertNever(mode);
      }
      const statsSnapshot = this.globalConfiguration.config.proxyService?.stats;
      const poolStateValue = String(
        (statsSnapshot == null ? undefined : statsSnapshot.poolState) || this.status.poolState || "ok"
      );
      if (poolStateValue === "refresh_failed" || poolStateValue === "paused") {
        return poolStateValue;
      } else {
        return "ok";
      }
    }
    configuredRefreshFailureMessage() {
      const failureStats = this.globalConfiguration.config.proxyService?.stats;
      return (
        String(
          (failureStats == null ? undefined : failureStats.lastError) ||
            (failureStats == null ? undefined : failureStats.lastFailure)?.message ||
            ""
        ).trim() || "代理池刷新失败"
      );
    }
    assertProviderHealthyForAllocation() {
      if (this.currentMode() === "tunnel") {
        return;
      }
      const currentPoolState = this.configuredPoolState();
      this.status.poolState = currentPoolState;
      if (currentPoolState === "refresh_failed" || currentPoolState === "paused") {
        this.status.lastError = this.configuredRefreshFailureMessage();
        this.refreshStatus();
        throw new AppError("PROXY_POOL_REFRESH_FAILED", "代理池刷新失败：" + this.status.lastError);
      }
    }
    async ensurePool(forceRefresh = false): Promise<void> {
      if (this.currentMode() !== "pool") {
        return;
      }
      this.cleanupExpired();
      const pool = this.globalConfiguration.config.proxyService.pool;
      if (!(pool == null ? undefined : pool.provider)?.key) {
        return;
      }
      const minPoolSize = clampInteger(pool.minAvailable, 0, 0, MAX_PROXY_POOL_RECORDS);
      const targetPoolSize = Math.max(minPoolSize, clampInteger(pool.targetSize, 10, 1, MAX_PROXY_POOL_RECORDS));
      const availableCount = this.pool.filter((item2) => this.isAvailable(item2)).length;
      if (!forceRefresh && availableCount >= minPoolSize && this.pool.length >= targetPoolSize) {
        return;
      }
      if (this.poolFetchPromise) {
        return this.poolFetchPromise;
      }
      const freeSlotCount = Math.max(0, MAX_PROXY_POOL_RECORDS - this.pool.length);
      const fetchCount = Math.min(
        freeSlotCount,
        Math.max(
          clampInteger(pool.fetchBatch, 1, 1, MAX_PROXY_POOL_RECORDS),
          targetPoolSize - this.pool.length,
          minPoolSize - availableCount
        )
      );
      if (fetchCount <= 0) {
        return;
      }
      const proxies = this.fetchProxies("pool", fetchCount);
      this.poolFetchPromise = proxies;
      try {
        await proxies;
      } finally {
        if (this.poolFetchPromise === proxies) {
          this.poolFetchPromise = null;
        }
      }
    }
    async fetchProxies(sourceType: ProxySourceType, requestCount = 1): Promise<void> {
      const proxyConfigForFetch = this.globalConfiguration.config.proxyService;
      const providerConfig = sourceType === "pool" ? proxyConfigForFetch.pool.provider : proxyConfigForFetch.tunnel;
      if (!(providerConfig == null ? undefined : providerConfig.key)) {
        throw new AppError("PROXY_PROVIDER_KEY_EMPTY", "Proxy provider key is empty");
      }
      const neededCount = sourceType === "pool" ? Math.max(0, MAX_PROXY_POOL_RECORDS - this.pool.length) : 1;
      if (neededCount <= 0) {
        return;
      }
      const clampedFetchCount = clampInteger(
        requestCount,
        1,
        1,
        Math.min(neededCount, sourceType === "pool" ? MAX_PROXY_POOL_RECORDS : 10)
      );
      try {
        const fetched = await this.provider.fetchRecords(sourceType, clampedFetchCount);
        const newRecords = fetched.records;
        const timestamp = fetched.timestamp;
        const validationResults = await this.validateRecords(newRecords, sourceType);
        if (validationResults.length === 0) {
          throw new AppError("PROXY_VALIDATION_ALL_FAILED", "代理可用性检测失败，未获得可用代理");
        }
        if (sourceType === "pool") {
          const freeCapacity = Math.max(0, MAX_PROXY_POOL_RECORDS - this.pool.length);
          const acceptedRecords = validationResults.slice(0, freeCapacity);
          const overflowRecords = validationResults.slice(freeCapacity);
          this.pool.push(...acceptedRecords);
          if (overflowRecords.length) {
            void this.releaseRecords(overflowRecords);
          }
        } else {
          this.pool = validationResults.slice(0, 1);
          if (validationResults.length > 1) {
            void this.releaseRecords(validationResults.slice(1));
          }
        }
        this.status.lastFetchedAt = timestamp;
        this.status.failures = 0;
        this.status.lastError = undefined;
        this.status.poolState = "ok";
        this.status.firstFailureAt = undefined;
        this.status.lastFailure = undefined;
        this.refreshStatus();
      } catch (err4) {
        const proxyProviderRequestFailed = "Proxy provider request failed";
        const error = new AppError("PROXY_PROVIDER_REQUEST_FAILED", proxyProviderRequestFailed);
        this.recordFailure(error, proxyProviderRequestFailed);
        this.quarantineAvailableRecords(proxyProviderRequestFailed);
        log.default.warn("[Proxy] fetch " + sourceType + " proxies failed:", (0, utils.safeErrorLogMetadata)(err4));
        throw error;
      }
    }
    async validateRecords(recordList: ProxyRecord[], validationMode: ProxySourceType): Promise<ProxyRecord[]> {
      return this.provider.validateRecords(recordList, validationMode);
    }
    async validateRecord(poolRecord: ProxyRecord, recordMode: ProxySourceType): Promise<ProxyValidationResult> {
      return this.provider.validateRecord(poolRecord, recordMode);
    }
    refreshStatus() {
      this.updateStatusCounters();
    }
    recordFailure(failureKey: string | object, lastError = "Proxy configuration failed") {
      if (failureKey && typeof failureKey == "object") {
        if (this.recordedFailures.has(failureKey)) {
          return;
        }
        this.recordedFailures.add(failureKey);
      }
      this.status.failures += 1;
      this.status.lastError = lastError;
      this.status.poolState = "refresh_failed";
      const timestamp2 = this.clock.now();
      this.status.firstFailureAt = this.status.firstFailureAt || timestamp2;
      this.status.lastFailure = {
        failedAt: timestamp2,
        firstFailedAt: this.status.firstFailureAt,
        consecutiveFailures: this.status.failures,
        message: lastError,
      };
      this.refreshStatus();
    }
    updateStatusCounters() {
      let lastError2;
      let failureStreak = 0;
      let assignedCount = 0;
      this.pool.forEach((item6) => {
        if (item6.assignedTo || item6.status === "assigned") {
          assignedCount += 1;
        } else if (this.isAvailable(item6)) {
          failureStreak += 1;
        }
      });
      if (
        this.currentMode() === "tunnel" &&
        String(this.globalConfiguration.config.proxyService?.tunnel?.server || "").trim()
      ) {
        failureStreak = (
          (lastError2 = this.status.lastError) === null || lastError2 === undefined
            ? undefined
            : lastError2.includes("外部代理连接失败")
        )
          ? 0
          : 1;
      }
      const configuredState = this.configuredPoolState();
      if (configuredState !== "ok") {
        failureStreak = 0;
        this.status.lastError = this.configuredRefreshFailureMessage();
      }
      this.status.available = failureStreak;
      this.status.assigned = assignedCount;
      this.status.total =
        this.currentMode() === "tunnel" &&
        String(this.globalConfiguration.config.proxyService?.tunnel?.server || "").trim()
          ? 1
          : this.pool.length;
      this.status.mode = this.currentMode();
      this.status.poolState = configuredState;
      this.status.records = this.pool.slice(0, MAX_PROXY_POOL_RECORDS).map((item7) => ({
        proxyId: item7.id,
        fetchedAt: item7.fetchedAt,
        expiresAt: item7.expiresAt || item7.deadline,
        lastSuccessAt: item7.lastSuccessAt,
        lastCheckedAt: item7.lastCheckedAt,
        consecutiveFailures: item7.consecutiveFailures,
        status: this.isExpired(item7) ? "expired" : item7.status,
        assignedInstances: [...item7.assignedInstances],
        lastError: item7.lastError,
      }));
    }
    cleanupExpired(): void {
      const timestamp3 = this.clock.now();
      const expiredRecords: ProxyRecord[] = [];
      this.pool = this.pool.filter(
        (item8) =>
          !this.isExpired(item8, timestamp3) ||
          (expiredRecords.push(item8),
          (item8.status = "expired"),
          item8.assignedTo && this.assigned.delete(item8.assignedTo),
          false)
      );
      if (expiredRecords.length) {
        this.releaseRecords(expiredRecords).catch((err5) => {
          log.default.warn(
            "[Proxy] release expired proxies failed:",
            (err5 == null ? undefined : errorMessage(err5)) || err5
          );
        });
      }
      this.updateStatusCounters();
    }
    isExpired(expiringRecord: ProxyRecord, nowMs = this.clock.now()): boolean {
      return (
        (!!expiringRecord.deadline && !!(expiringRecord.deadline < nowMs)) ||
        (!!expiringRecord.expiresAt && !!(expiringRecord.expiresAt < nowMs))
      );
    }
    isAvailable(candidateRecord: ProxyRecord): boolean {
      return !candidateRecord.assignedTo && candidateRecord.status === "available" && !this.isExpired(candidateRecord);
    }
    quarantineAvailableRecords(lastError3: string): void {
      this.pool.forEach((item9) => {
        if (!item9.assignedTo) {
          if (item9.status === "available") {
            item9.status = "quarantined";
            item9.lastError = lastError3;
            item9.lastCheckedAt = this.clock.now();
          }
        }
      });
      this.refreshStatus();
    }
    async resolveForInstance(instance: ProxyConsumerInstance): Promise<ProxyConnectOptions | null> {
      try {
        return await this.resolveForInstanceInternal(instance);
      } catch (err6) {
        const failureMessage =
          err6 instanceof Error && /外部代理连接失败|代理池刷新失败/.test(err6.message)
            ? err6.message
            : "Proxy configuration failed";
        this.recordFailure(err6 instanceof Error ? err6 : new Error(String(err6)), failureMessage);
        throw err6;
      }
    }
    async resolveForInstanceInternal(instanceContext: ProxyConsumerInstance): Promise<ProxyConnectOptions | null> {
      const proxyOptions = this.globalConfiguration.config.proxyService;
      const set = new Set(
        (proxyOptions.autoProxyImages || [])
          .slice(0, 1000)
          .map((item10: unknown) =>
            String(item10 || "")
              .trim()
              .toLowerCase()
          )
          .filter(Boolean)
      );
      const imageName = String(instanceContext.config.docker?.image || "")
        .trim()
        .toLowerCase();
      const imageMatches = imageName && set.has(imageName);
      let policy = this.resolvePolicy(instanceContext, proxyOptions.defaultPolicy);
      if (imageMatches && policy !== "disabled") {
        policy = "enabled";
      }
      if (policy !== "enabled" || this.currentMode() === "disabled") {
        return null;
      }
      const server = String(instanceContext.config.proxy?.customProxy?.server || "").trim();
      if (server) {
        const timestamp4 = this.clock.now();
        return this.buildProxyResponse(
          {
            id: proxyId.asProxyId("custom_" + instanceContext.instanceUuid + "_" + timestamp4),
            server: server,
            fetchedAt: timestamp4,
            assignedInstances: [],
            consecutiveFailures: 0,
            status: "available",
            createdAt: timestamp4,
          },
          instanceContext
        );
      }
      const ctx = this.assigned.get(instanceContext.instanceUuid);
      if (ctx && !this.isExpired(ctx) && ctx.status !== "failed" && ctx.status !== "quarantined") {
        ctx.lastUsedAt = this.clock.now();
        return this.buildProxyResponse(ctx, instanceContext);
      }
      const server2 = this.currentMode() === "tunnel" ? String(proxyOptions.tunnel?.server || "").trim() : "";
      if (server2) {
        const tunnelRecord: ProxyRecord = {
          id: proxyId.asProxyId("manual_" + server2),
          server: server2,
          fetchedAt: this.clock.now(),
          assignedInstances: [],
          consecutiveFailures: 0,
          status: "available",
          createdAt: this.clock.now(),
        };
        const tunnelValidation = await this.validateRecord(tunnelRecord, "tunnel");
        if (!tunnelValidation.ok) {
          tunnelRecord.status = "failed";
          tunnelRecord.lastError = tunnelValidation.reason || "代理可用性检测失败";
          tunnelRecord.consecutiveFailures += 1;
          this.recordFailure(
            new Error(tunnelRecord.lastError),
            "实例正在运行，但外部代理连接失败：" + tunnelRecord.lastError
          );
          throw new AppError("PROXY_EXTERNAL_CONNECT_FAILED", "外部代理连接失败：" + tunnelRecord.lastError);
        }
        this.status.failures = 0;
        this.status.lastError = undefined;
        this.status.poolState = "ok";
        this.status.firstFailureAt = undefined;
        this.status.lastFailure = undefined;
        this.refreshStatus();
        return this.buildProxyResponse(tunnelRecord, instanceContext);
      }
      if (this.currentMode() === "tunnel") {
        throw new AppError("PROXY_TUNNEL_ADDRESS_MISSING", "未配置长效隧道代理地址");
      }
      if (this.currentMode() === "pool") {
        this.assertProviderHealthyForAllocation();
        await this.ensurePool();
        let availableRecord = this.pool.find((item11) => this.isAvailable(item11));
        if (!availableRecord) {
          await this.ensurePool(true);
          availableRecord = this.pool.find((item12) => this.isAvailable(item12));
        }
        if (!availableRecord) {
          throw new AppError("PROXY_POOL_EMPTY", "Proxy pool is empty");
        }
        availableRecord.assignedTo = instanceContext.instanceUuid;
        availableRecord.status = "assigned";
        availableRecord.assignedInstances = [instanceContext.instanceUuid];
        availableRecord.lastUsedAt = this.clock.now();
        this.assigned.set(instanceContext.instanceUuid, availableRecord);
        instanceContext.once("exit", () => this.releaseInstance(instanceContext.instanceUuid));
        this.refreshStatus();
        return this.buildProxyResponse(availableRecord, instanceContext);
      }
      return null;
    }
    buildProxyResponse(proxyRecord: ProxyRecord, instanceInfo: ProxyConsumerInstance): ProxyConnectOptions {
      const proxyConfigSnapshot = this.globalConfiguration.config.proxyService;
      const customProxy = instanceInfo.config.proxy?.customProxy;
      const customProxyServer = String((customProxy == null ? undefined : customProxy.server) || "").trim();
      const hasCustomProxy = Boolean(customProxyServer);
      const poolProtocol = proxyConfigSnapshot.pool?.provider?.protocol || "http";
      const tunnelProtocol = proxyConfigSnapshot.tunnel?.protocol || poolProtocol;
      const protocol2 =
        (customProxy == null ? undefined : customProxy.protocol) ||
        (this.currentMode() === "tunnel" ? tunnelProtocol : poolProtocol);
      const username = hasCustomProxy
        ? (customProxy == null ? undefined : customProxy.username) || ""
        : this.currentMode() === "tunnel"
          ? proxyConfigSnapshot.tunnel?.key || ""
          : proxyConfigSnapshot.pool?.provider?.key || "";
      const password = hasCustomProxy
        ? (customProxy == null ? undefined : customProxy.password) || ""
        : (this.currentMode() === "tunnel" && proxyConfigSnapshot.tunnel?.password) || "";
      const filePath = [instanceInfo.config.proxy?.noProxy, process.env.NO_PROXY, process.env.no_proxy]
        .filter(Boolean)
        .join(",");
      const url4 = hasCustomProxy
        ? customProxyServer.includes("://")
          ? customProxyServer
          : protocol2 + "://" + customProxyServer
        : protocol2 + "://" + proxyRecord.server;
      const proxyConnectOptions: ProxyConnectOptions = {
        url: (0, docker.assertCredentialFreeTenantProxy)({
          url: url4,
        }),
        protocol: protocol2,
        noProxy: this.buildNoProxy(filePath),
      };
      const useTunnelCredentials = !hasCustomProxy && this.currentMode() === "tunnel";
      if ((hasCustomProxy || useTunnelCredentials) && (username || password)) {
        proxyConnectOptions.credentials = {
          username: username,
          password: password,
        };
      } else {
        (0, docker.assertTenantProxyCredentialsAbsent)(username, password);
      }
      return proxyConnectOptions;
    }
    buildNoProxy(noProxyList: string): string {
      const normalizedHosts = noProxyList
        .split(",")
        .slice(0, 256)
        .map((item13) => item13.trim())
        .filter(Boolean)
        .map((item14) => item14.slice(0, 256));
      return Array.from(new Set(["127.0.0.1", "localhost", ...normalizedHosts])).join(",");
    }
    resolvePolicy(policyInstance: ProxyConsumerInstance, defaultPolicy: string): string {
      const policyValue = policyInstance.config.proxy?.policy || "inherit";
      if (policyValue === "inherit") {
        return defaultPolicy;
      } else {
        return policyValue;
      }
    }
    releaseInstance(instanceUuid: string): void {
      const assignedRecord = this.assigned.get(instanceUuid);
      if (assignedRecord) {
        assignedRecord.assignedTo = undefined;
        assignedRecord.status = this.isExpired(assignedRecord) ? "expired" : "available";
        assignedRecord.assignedInstances = assignedRecord.assignedInstances.filter((item15) => item15 !== instanceUuid);
        assignedRecord.lastUsedAt = this.clock.now();
        this.assigned.delete(instanceUuid);
        this.refreshStatus();
      }
    }
    async releaseRecords(releasedRecords: ProxyRecord[]): Promise<void> {
      await this.provider.releaseRecords(releasedRecords);
    }
    async releaseAll(): Promise<void> {
      const poolRecords = [...this.pool];
      this.pool = [];
      this.assigned.clear();
      await this.releaseRecords(poolRecords);
      this.refreshStatus();
    }
    async releaseByIps(ipsToRelease: string[]): Promise<void> {
      if (!ipsToRelease.length) {
        return;
      }
      const set2 = new Set(
        ipsToRelease
          .slice(0, MAX_PROXY_POOL_RECORDS)
          .map((item17) => buildTaskId(item17))
          .filter(Boolean)
      );
      const removedRecords: ProxyRecord[] = [];
      this.pool = this.pool.filter((item18) => {
        let server4;
        const serverHost = (
          (server4 = item18.server) === null || server4 === undefined ? undefined : server4.split(":")
        )?.[0];
        return (
          !serverHost ||
          !set2.has(serverHost) ||
          (removedRecords.push(item18), item18.assignedTo && this.assigned.delete(item18.assignedTo), false)
        );
      });
      if (removedRecords.length) {
        await this.releaseRecords(removedRecords);
      }
      this.refreshStatus();
    }
    clearTimers(): void {
      this.timers.forEach((item19) => clearInterval(item19));
      this.timers = [];
    }
    getStatus() {
      this.cleanupExpired();
      return {
        ...this.status,
        tasks: this.queryCache.tasks.map((item20) => ({
          ...item20,
          ips: [...item20.ips],
        })),
        lastQueryAt: this.queryCache.lastUpdate,
      };
    }
    async queryTasks(forceQuery = false): Promise<ProxyTaskRecord[]> {
      const queryConfig = this.globalConfiguration.config.proxyService;
      const queryProvider =
        queryConfig.mode === "pool"
          ? queryConfig.pool.provider
          : queryConfig.tunnel || queryConfig.pool.provider || queryConfig.tunnel;
      if (!(queryProvider == null ? undefined : queryProvider.key)) {
        return [];
      }
      const timestamp5 = this.clock.now();
      if (!forceQuery && timestamp5 - this.queryCache.lastUpdate < 10000) {
        return this.queryCache.tasks;
      }
      try {
        const tasks = await this.provider.queryTasks(queryProvider.key);
        this.queryCache = {
          lastUpdate: timestamp5,
          tasks: tasks,
        };
        return tasks;
      } catch (err8) {
        log.default.warn("[Proxy] query tasks failed:", (0, utils.safeErrorLogMetadata)(err8));
        return this.queryCache.tasks;
      }
    }
  }
  __fly_exp_0 = DockerProxyService;
}
const __fly_api = {
  DockerProxyService: __fly_exp_0,
  setProxyValidatorForTests: __fly_exp_1,
  TENANT_PROXY_CREDENTIALS_UNSUPPORTED_MESSAGE: __fly_exp_2,
  MAX_PROXY_POOL_RECORDS: __fly_exp_3,
  MAX_PROXY_QUERY_TASKS: __fly_exp_4,
  MAX_PROXY_IPS_PER_TASK: __fly_exp_5,
  MAX_PROXY_API_RESPONSE_BYTES: __fly_exp_6,
};
export type DockerProxyServiceInstance = InstanceType<typeof __fly_api.DockerProxyService>;
export default __fly_api;
