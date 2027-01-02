import __fly_random_0 from "@flymanager/runtime-ports/random";
import * as __fly_ext_1 from "zod";
/**
 * 全局配置默认值/归一化/持久化（platform 模块）。
 */
import type {
  ProxyDefaultPolicy,
  ProxyFailureInfo,
  ProxyPoolState,
  ProxyProtocol,
  ProxyServiceMode,
  ProxyTaskRecord,
  RandomPort,
} from "@flymanager/contracts/types";

const MAX_DAEMON_FILE_TASKS = 32;
const MAX_DAEMON_PUBLIC_DOWNLOADS = 32;
const MAX_PORT_ASSIGN_INTERVAL = 1024;
const MAX_PANEL_IP_ALLOWLIST_ENTRIES = 256;
const MAX_FORBIDDEN_GLOBAL_RULES = 1024;
const MAX_FORBIDDEN_DOCKER_IMAGES = 256;
const MAX_FORBIDDEN_RULES_PER_IMAGE = 256;
const MAX_AUTO_PROXY_IMAGES = 256;
const MAX_RESTART_WINDOW_MINUTES = 10080;
const MAX_RESTARTS_PER_WINDOW = 1000;
const MAX_KEYWORD_BYTES = 1024;

export interface ArchiveSecurityConfig {
  maxEntries: number;
  maxExpandedBytes: number;
  maxExpansionRatio: number;
  allowLegacyNonZipExtraction: boolean;
}

interface ProxyTunnelConfig {
  key: string;
  password: string;
  server: string;
  area: string;
  isp: number;
  minLiveSeconds: number;
  maxRequestsPerMinute: number;
  protocol: ProxyProtocol | undefined;
}

interface ProxyPoolProvider {
  key: string;
  area: string;
  isp: number;
  protocol: ProxyProtocol | undefined;
}

interface ProxyPoolConfig {
  fetchBatch: number;
  targetSize: number;
  minAvailable: number;
  refreshIntervalSeconds: number;
  provider: ProxyPoolProvider;
}

interface ProxyStatsConfig {
  lastFetchedAt: number | undefined;
  lastQueryAt: number;
  available: number;
  assigned: number;
  failures: number;
  lastError: string | undefined;
  total: number;
  mode: ProxyServiceMode;
  poolState: ProxyPoolState;
  firstFailureAt: number | undefined;
  lastFailure: ProxyFailureInfo | undefined;
  tasks: ProxyTaskRecord[];
  [key: string]: unknown;
}

interface ProxyServiceConfig {
  mode: ProxyServiceMode;
  defaultPolicy: ProxyDefaultPolicy;
  autoProxyImages: string[];
  tunnel: ProxyTunnelConfig;
  pool: ProxyPoolConfig;
  stats: ProxyStatsConfig;
}

interface ForbiddenDownloadFiles {
  global: string[];
  dockerImages: Record<string, string[]>;
}

interface TerminalKeywordTriggers {
  enabled: boolean;
  rules: unknown[];
}

interface RestartProtectionConfigLike {
  enabled: boolean;
  timeWindowMinutes: number;
  maxRestarts: number;
}

import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_2 from "./subsystem-new.js";

/** 配置字段加解密编解码器。 */
export interface ConfigSecretCodec {
  sealField(value: string, context: string): string;
  openField(value: string, context: string): string;
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
let __fly_exp_9;
let __fly_exp_10;
let __fly_exp_11;
let __fly_exp_12;
let __fly_exp_13;
let __fly_exp_14;
let __fly_exp_15;
{
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const asRecord = __fly_dep_0.asRecord;
  const cloneJson = __fly_dep_0.cloneJson;
  interface ZodSchemaLike {
    safeParse(input: unknown): { success: boolean; data?: Record<string, unknown> };
  }
  interface ZodObjectLike extends ZodSchemaLike {
    passthrough(): ZodObjectLike;
  }
  const zod = __fly_ext_1 as unknown as {
    z: { unknown(): ZodSchemaLike; object(shape: Record<string, ZodSchemaLike>): ZodObjectLike };
  };
  /** 持久化 Config/*.json 的顶层信封：必须是 JSON 对象；字段级兼容/迁移仍由下方归一化逻辑负责。 */
  const persistedConfigEnvelopeSchema = zod.z
    .object({
      version: zod.z.unknown(),
      adminKey: zod.z.unknown(),
    })
    .passthrough();

  const nullRecord = __fly_dep_0.nullRecord;
  const storageModule = __fly_dep_2;
  const storage = storageModule;
  let secretCodec: ConfigSecretCodec = {
    sealField: (value): string => value,
    openField: (value): string => value,
  };
  __fly_exp_0 = function setConfigSecretCodec(codec: ConfigSecretCodec): void {
    secretCodec = codec;
  };

  const DEFAULT_ARCHIVE_SECURITY: ArchiveSecurityConfig = {
    maxEntries: 10000,
    maxExpandedBytes: 5368709120,
    maxExpansionRatio: 200,
    allowLegacyNonZipExtraction: false,
  };
  __fly_exp_1 = DEFAULT_ARCHIVE_SECURITY;

  __fly_exp_2 = MAX_DAEMON_FILE_TASKS;
  __fly_exp_3 = MAX_DAEMON_PUBLIC_DOWNLOADS;
  __fly_exp_4 = MAX_PORT_ASSIGN_INTERVAL;
  __fly_exp_5 = MAX_PANEL_IP_ALLOWLIST_ENTRIES;
  __fly_exp_6 = MAX_FORBIDDEN_GLOBAL_RULES;
  __fly_exp_7 = MAX_FORBIDDEN_DOCKER_IMAGES;
  __fly_exp_8 = MAX_FORBIDDEN_RULES_PER_IMAGE;
  __fly_exp_9 = MAX_AUTO_PROXY_IMAGES;
  __fly_exp_10 = MAX_RESTART_WINDOW_MINUTES;
  __fly_exp_11 = MAX_RESTARTS_PER_WINDOW;

  function generateKey(random: RandomPort = __fly_random_0): string {
    const raw = "" + random.uuid().replace(/-/gim, "");
    return raw.slice(0, raw.length / 2 - 1) + "" + random.uuid().replace(/-/gim, "");
  }

  function isConfigLike(value: unknown): value is Config {
    return typeof value === "object" && value !== null;
  }

  class Config {
    constructor(random: RandomPort = __fly_random_0) {
      this.key = generateKey(random);
      this.adminKey = generateKey(random);
    }
    version = 3;
    ip = "127.0.0.1";
    port = 11522;
    prefix = "";
    key = "";
    adminKey = "";
    maxFileTask = 2;
    maxZipFileSize = 200;
    language = "en_us";
    defaultInstancePath = "";
    allocatablePortRange = [10010, 65500];
    currentAllocatablePort = 10010;
    portAssignInterval = 5;
    uploadSpeedRate = 0;
    downloadSpeedRate = 0;
    maxDownloadFromUrlFileCount = 1;
    whiteListPanelIp = true;
    whiteListPanelIps: string[] = ["127.0.0.1", "::1"];
    ssl = false;
    sslPemPath = "";
    sslKeyPath = "";
    forbiddenDownloadFiles: ForbiddenDownloadFiles = { global: [], dockerImages: {} };
    archiveSecurity: ArchiveSecurityConfig = { ...DEFAULT_ARCHIVE_SECURITY };
    proxyService: ProxyServiceConfig = {
      mode: "disabled",
      defaultPolicy: "inherit",
      autoProxyImages: [],
      tunnel: {
        key: "",
        password: "",
        server: "",
        area: "",
        isp: 0,
        minLiveSeconds: 120,
        maxRequestsPerMinute: 60,
        protocol: undefined,
      },
      pool: {
        fetchBatch: 5,
        targetSize: 30,
        minAvailable: 5,
        refreshIntervalSeconds: 30,
        provider: { key: "", area: "", isp: 0, protocol: undefined },
      },
      stats: {
        lastFetchedAt: undefined,
        lastQueryAt: 0,
        available: 0,
        assigned: 0,
        failures: 0,
        lastError: undefined,
        total: 0,
        mode: "disabled",
        poolState: "ok",
        firstFailureAt: undefined,
        lastFailure: undefined,
        tasks: [],
      },
    };
    restartProtectionConfig: RestartProtectionConfigLike = { enabled: true, timeWindowMinutes: 5, maxRestarts: 5 };
    terminalKeywordTriggers: TerminalKeywordTriggers = { enabled: false, rules: [] };
    restartStopMessage = "实例在短时间内频繁重启，自动重启保护已启动";
  }

  function clampInt(value: unknown, fallback: number, min: number, max: number): number {
    const numeric = Number(value);
    return Number.isSafeInteger(numeric) ? Math.min(max, Math.max(min, numeric)) : fallback;
  }

  function keywordBytes(value: string, maxBytes: number): string {
    if (Buffer.byteLength(value, "utf8") <= maxBytes) return value;
    let low = 0;
    let high = value.length;
    while (low < high) {
      const middle = Math.ceil((low + high) / 2);
      if (Buffer.byteLength(value.slice(0, middle), "utf8") <= maxBytes) low = middle;
      else high = middle - 1;
    }
    return value.slice(0, low);
  }

  function boundedStringList(value: unknown, maxEntries: number, maxBytes: number = MAX_KEYWORD_BYTES): string[] {
    if (!Array.isArray(value)) return [];
    const items = asUnknownArray(value);
    const result: string[] = [];
    const seen = new Set<string>();
    const limit = Math.min(items.length, maxEntries);
    for (let index = 0; index < limit; index += 1) {
      const item = items[index];
      if (!["string", "number"].includes(typeof item)) continue;
      const keyword = keywordBytes(String(item), maxBytes);
      if (keyword && !seen.has(keyword)) {
        seen.add(keyword);
        result.push(keyword);
      }
    }
    return result;
  }

  function normalizeForbidden(value: unknown): ForbiddenDownloadFiles {
    const input: Record<string, unknown> =
      value && typeof value === "object" && !Array.isArray(value) ? asRecord(value) : {};
    const dockerImages: Record<string, string[]> = nullRecord<string[]>();
    const source = input.dockerImages;
    if (source && typeof source === "object" && !Array.isArray(source)) {
      let count = 0;
      for (const key in source) {
        if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
        if (count >= MAX_FORBIDDEN_DOCKER_IMAGES) break;
        if (["__proto__", "prototype", "constructor"].includes(key)) continue;
        const safeKey = keywordBytes(key, MAX_KEYWORD_BYTES);
        const descriptor = Object.getOwnPropertyDescriptor(source, key);
        if (safeKey && descriptor && "value" in descriptor) {
          Object.defineProperty(dockerImages, safeKey, {
            configurable: true,
            enumerable: true,
            writable: true,
            value: boundedStringList(descriptor.value, MAX_FORBIDDEN_RULES_PER_IMAGE),
          });
          count += 1;
        }
      }
    }
    return {
      global: boundedStringList(input.global, MAX_FORBIDDEN_GLOBAL_RULES),
      dockerImages,
    };
  }

  function normalizeDaemonConfigGrowthBounds(config: Config): Config {
    config.maxFileTask = clampInt(config.maxFileTask, 2, 1, MAX_DAEMON_FILE_TASKS);
    config.maxDownloadFromUrlFileCount = clampInt(
      config.maxDownloadFromUrlFileCount,
      1,
      0,
      MAX_DAEMON_PUBLIC_DOWNLOADS
    );
    config.portAssignInterval = clampInt(config.portAssignInterval, 5, 1, MAX_PORT_ASSIGN_INTERVAL);
    const range = Array.isArray(config.allocatablePortRange) ? config.allocatablePortRange : [];
    const start = clampInt(range[0], 10010, 1, 65534);
    const end = clampInt(range[1], 65500, start + 1, 65535);
    config.allocatablePortRange = start < end ? [start, end] : [10010, 65500];
    config.currentAllocatablePort = clampInt(
      config.currentAllocatablePort,
      config.allocatablePortRange[0]!,
      config.allocatablePortRange[0]!,
      config.allocatablePortRange[1]!
    );
    config.whiteListPanelIps = boundedStringList(config.whiteListPanelIps, MAX_PANEL_IP_ALLOWLIST_ENTRIES, 512);
    config.forbiddenDownloadFiles = normalizeForbidden(config.forbiddenDownloadFiles);
    config.proxyService.autoProxyImages = boundedStringList(
      config.proxyService?.autoProxyImages,
      MAX_AUTO_PROXY_IMAGES
    );
    const restart: Partial<RestartProtectionConfigLike> = config.restartProtectionConfig || {};
    config.restartProtectionConfig = {
      enabled: restart.enabled !== false,
      timeWindowMinutes: clampInt(restart.timeWindowMinutes, 5, 1, MAX_RESTART_WINDOW_MINUTES),
      maxRestarts: clampInt(restart.maxRestarts, 5, 1, MAX_RESTARTS_PER_WINDOW),
    };
    config.restartStopMessage = keywordBytes(
      typeof config.restartStopMessage === "string" && config.restartStopMessage.trim()
        ? config.restartStopMessage
        : "实例在短时间内频繁重启，自动重启保护已启动",
      4096
    );
    const triggers = config.terminalKeywordTriggers;
    const rules = Array.isArray(triggers?.rules) ? triggers.rules : [];
    config.terminalKeywordTriggers = {
      enabled: triggers?.enabled === true,
      rules: rules.slice(0, 20).map((item: unknown) => {
        const rule: Record<string, unknown> = item && typeof item === "object" ? asRecord(item) : {};
        return {
          keyword: keywordBytes(typeof rule.keyword === "string" ? rule.keyword : "", 640),
          message: keywordBytes(typeof rule.message === "string" ? rule.message : "", 4096),
          enabled: rule.enabled !== false,
          matchMode: ["contains", "equals", "regex"].includes(String(rule.matchMode)) ? rule.matchMode : "contains",
          caseSensitive: rule.caseSensitive === true,
          cooldownSeconds: clampInt(rule.cooldownSeconds, 30, 0, 3600),
        };
      }),
    };
    return config;
  }

  __fly_exp_12 = Config;
  __fly_exp_13 = normalizeDaemonConfigGrowthBounds;

  class ConfigManager {
    static ID = "global";
    config: Config;
    persistedSnapshot: Config | null = null;

    constructor(random: RandomPort = __fly_random_0) {
      this.config = new Config(random);
    }

    clone<T>(value: T): T {
      return cloneJson<T>(value);
    }

    restoreInPlace(snapshot: Config): void {
      const parsed = this.clone(snapshot);
      const configRecord = asRecord(this.config);
      for (const key of Object.keys(configRecord)) delete configRecord[key];
      for (const [key, value] of Object.entries(parsed)) {
        Object.defineProperty(configRecord, key, { configurable: true, enumerable: true, value, writable: true });
      }
    }

    persist(value: Config): void {
      const sealed = {
        ...value,
        key: secretCodec.sealField(value.key, "daemon-config:key"),
        adminKey: secretCodec.sealField(value.adminKey, "daemon-config:adminKey"),
      };
      storage.default.store("Config", ConfigManager.ID, sealed);
    }

    unseal(value: Config): Config {
      if (!value || typeof value !== "object") return value;
      return {
        ...value,
        key: secretCodec.openField(value.key, "daemon-config:key"),
        adminKey: secretCodec.openField(value.adminKey, "daemon-config:adminKey"),
      };
    }

    load(): void {
      this.persistedSnapshot = null;
      let disk: Record<string, unknown> | null = null;
      try {
        const path = "Config/" + ConfigManager.ID + ".json";
        if (storage.default.fileExists(path)) {
          const rawDisk: unknown = JSON.parse(storage.default.readFile(path));
          const parsedDisk = persistedConfigEnvelopeSchema.safeParse(rawDisk);
          disk = parsedDisk.success && parsedDisk.data ? parsedDisk.data : null;
        }
      } catch {
        /* best-effort: 配置读取失败回退默认值 */
      }
      const loadedRaw = storage.default.load("Config", Config, ConfigManager.ID);
      let loaded: Config | null = isConfigLike(loadedRaw) ? loadedRaw : null;
      if (loaded == null) {
        loaded = new Config();
        this.persist(loaded);
      } else {
        loaded = this.unseal(loaded);
        const defaults = new Config();
        let changed = false;
        const diskVersion = Number(disk?.version);
        if (!disk || typeof disk.adminKey !== "string" || !disk.adminKey.trim()) {
          loaded.adminKey = defaults.adminKey;
          changed = true;
        }
        if (!Number.isFinite(diskVersion) || diskVersion < 3) {
          loaded.version = 3;
          changed = true;
        }
        if (typeof loaded.maxDownloadFromUrlFileCount !== "number" || loaded.maxDownloadFromUrlFileCount < 0)
          loaded.maxDownloadFromUrlFileCount = defaults.maxDownloadFromUrlFileCount;
        if (typeof loaded.whiteListPanelIp !== "boolean") loaded.whiteListPanelIp = defaults.whiteListPanelIp;
        if (!Array.isArray(loaded.whiteListPanelIps)) loaded.whiteListPanelIps = defaults.whiteListPanelIps;
        if (typeof loaded.ssl !== "boolean") loaded.ssl = defaults.ssl;
        if (typeof loaded.sslPemPath !== "string") loaded.sslPemPath = defaults.sslPemPath;
        if (typeof loaded.sslKeyPath !== "string") loaded.sslKeyPath = defaults.sslKeyPath;
        const security = loaded.archiveSecurity;
        const positive = (value: unknown, fallback: number): number =>
          typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
        const positiveInt = (value: unknown, fallback: number): number =>
          typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : fallback;
        loaded.archiveSecurity = {
          maxEntries: positiveInt(security?.maxEntries, defaults.archiveSecurity.maxEntries),
          maxExpandedBytes: positiveInt(security?.maxExpandedBytes, defaults.archiveSecurity.maxExpandedBytes),
          maxExpansionRatio: positive(security?.maxExpansionRatio, defaults.archiveSecurity.maxExpansionRatio),
          allowLegacyNonZipExtraction: security?.allowLegacyNonZipExtraction === true,
        };
        if (loaded.forbiddenDownloadFiles) {
          loaded.forbiddenDownloadFiles = {
            global: Array.isArray(loaded.forbiddenDownloadFiles.global)
              ? loaded.forbiddenDownloadFiles.global
              : defaults.forbiddenDownloadFiles.global,
            dockerImages:
              loaded.forbiddenDownloadFiles.dockerImages &&
              typeof loaded.forbiddenDownloadFiles.dockerImages === "object"
                ? loaded.forbiddenDownloadFiles.dockerImages
                : defaults.forbiddenDownloadFiles.dockerImages,
          };
        } else {
          loaded.forbiddenDownloadFiles = defaults.forbiddenDownloadFiles;
        }
        loaded.proxyService = loaded.proxyService
          ? {
              ...defaults.proxyService,
              ...loaded.proxyService,
              autoProxyImages: Array.isArray(loaded.proxyService.autoProxyImages)
                ? loaded.proxyService.autoProxyImages
                : defaults.proxyService.autoProxyImages,
              tunnel: { ...defaults.proxyService.tunnel, ...loaded.proxyService?.tunnel },
              pool: {
                ...defaults.proxyService.pool,
                ...loaded.proxyService?.pool,
                provider: { ...defaults.proxyService.pool.provider, ...loaded.proxyService?.pool?.provider },
              },
              stats: { ...defaults.proxyService.stats, ...loaded.proxyService?.stats },
            }
          : defaults.proxyService;
        loaded.restartProtectionConfig = loaded.restartProtectionConfig
          ? { ...defaults.restartProtectionConfig, ...loaded.restartProtectionConfig }
          : { ...defaults.restartProtectionConfig };
        if (typeof loaded.restartStopMessage !== "string" || !loaded.restartStopMessage.trim())
          loaded.restartStopMessage = defaults.restartStopMessage;
        loaded.terminalKeywordTriggers = loaded.terminalKeywordTriggers
          ? {
              ...defaults.terminalKeywordTriggers,
              ...loaded.terminalKeywordTriggers,
              rules: Array.isArray(loaded.terminalKeywordTriggers?.rules)
                ? loaded.terminalKeywordTriggers.rules
                : defaults.terminalKeywordTriggers.rules,
            }
          : { ...defaults.terminalKeywordTriggers };
        if (changed) this.persist(loaded);
      }
      this.config = normalizeDaemonConfigGrowthBounds(loaded);
      this.persistedSnapshot = this.clone(loaded);
    }

    store(): void {
      try {
        normalizeDaemonConfigGrowthBounds(this.config);
        const snapshot = this.clone(this.config);
        this.persist(this.config);
        this.persistedSnapshot = snapshot;
      } catch (err) {
        if (this.persistedSnapshot) this.restoreInPlace(this.persistedSnapshot);
        throw err;
      }
    }
  }

  __fly_exp_14 = ConfigManager;
  __fly_exp_15 = (random: RandomPort = __fly_random_0): ConfigManager => new ConfigManager(random);
}
const __fly_api = {
  setConfigSecretCodec: __fly_exp_0,
  DEFAULT_ARCHIVE_SECURITY: __fly_exp_1,
  MAX_DAEMON_FILE_TASKS: __fly_exp_2,
  MAX_DAEMON_PUBLIC_DOWNLOADS: __fly_exp_3,
  MAX_PORT_ASSIGN_INTERVAL: __fly_exp_4,
  MAX_PANEL_IP_ALLOWLIST_ENTRIES: __fly_exp_5,
  MAX_FORBIDDEN_GLOBAL_RULES: __fly_exp_6,
  MAX_FORBIDDEN_DOCKER_IMAGES: __fly_exp_7,
  MAX_FORBIDDEN_RULES_PER_IMAGE: __fly_exp_8,
  MAX_AUTO_PROXY_IMAGES: __fly_exp_9,
  MAX_RESTART_WINDOW_MINUTES: __fly_exp_10,
  MAX_RESTARTS_PER_WINDOW: __fly_exp_11,
  Config: __fly_exp_12,
  normalizeDaemonConfigGrowthBounds: __fly_exp_13,
  ConfigManager: __fly_exp_14,
  createGlobalConfiguration: __fly_exp_15,
};
export type GlobalConfigurationInstance = InstanceType<typeof __fly_api.ConfigManager>;
export default __fly_api;
