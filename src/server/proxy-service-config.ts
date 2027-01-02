import __fly_ext_0 from "../platform/file-system.js";
import __fly_ext_1 from "i18next";
import type {
  ProxyFailureInfo,
  ProxyProtocol,
  ProxyServiceConfig,
  RestartProtectionConfig,
} from "@flymanager/contracts/types";
import type { FsExtraModule, I18nextModule } from "../module-shapes.js";

/** `server/router-navigation` 在本模块用到的注册面。 */
interface NavigationRouter {
  routerApp: {
    on(event: string, listener: (payload: unknown, ack: Record<string, unknown>) => unknown): void;
  };
}

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import type { DockerProxyServiceInstance } from "../proxies/docker-proxy-service.js";
import __fly_dep_0 from "../shared/type-guards.js";
import __fly_dep_1 from "../instances/lifecycle/instance-base.js";
import __fly_dep_2 from "../shared/socket-packet-response.js";
import __fly_dep_4 from "../shared/is-empty-to.js";
import __fly_dep_5 from "../shared/daemon-capability.js";
import __fly_dep_6 from "../platform/cpu-system-info.js";
import __fly_dep_7 from "../platform/pty-path-frpc.js";
import __fly_dep_8 from "../platform/global-config.js";
import __fly_dep_9 from "../platform/i18next-translate.js";
import __fly_dep_10 from "../platform/log4js-max-log.js";
import __fly_dep_11 from "../platform/cpu-new.js";
import __fly_dep_12 from "../platform/daemon-package-json.js";
import __fly_dep_13 from "../proxies/docker-proxy-service.js";
import __fly_dep_14 from "../proxies/redact-proxy-service.js";
import __fly_dep_15 from "../security/daemon-admin-capability.js";
import __fly_dep_16 from "../platform/http-client.js";
import __fly_dep_17 from "../shared/app-error.js";

let __fly_exp_0;
{
  const asRecord = __fly_dep_0.asRecord;
  const cloneJson = __fly_dep_0.cloneJson;

  const instanceBase = __fly_dep_1;
  const socketBase = __fly_dep_2;
  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: {
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
      proxyService?: DockerProxyServiceInstance;
    }
  ): void {
    const navigation = { routerApp };
    const instanceTasks = services?.instanceTasks;
    if (!instanceTasks)
      throw new __fly_dep_17.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/proxy-service-config] instanceTasks service is required"
      );
    const fsExtra = __fly_ext_0 as unknown as FsExtraModule;
    const i18next = __fly_ext_1 as unknown as I18nextModule;
    const utils = __fly_dep_4;
    const capability = __fly_dep_5;
    const systemInfoModule = __fly_dep_6;
    const paths = __fly_dep_7;
    const config = __fly_dep_8;
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new __fly_dep_17.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/proxy-service-config] globalConfiguration service is required"
      );
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };
    const i18n = __fly_dep_9;
    const log = __fly_dep_10;
    const cpuNewModule = __fly_dep_11;
    const cpuStats = cpuNewModule.createCpuStats();
    const utils2 = __fly_dep_12;
    const proxy = __fly_dep_13;
    const dockerProxyService =
      services?.proxyService ?? new proxy.DockerProxyService(globalConfiguration, __fly_dep_16.createHttpClient());
    const proxy2 = __fly_dep_14;
    const security = __fly_dep_15;
    const set = new Set(["contains", "equals", "regex"]);
    const PROXY_PROTOCOLS: readonly string[] = ["http", "https", "socks4", "socks5"];
    function isProxyProtocol(value: string): value is ProxyProtocol {
      return PROXY_PROTOCOLS.includes(value);
    }
    navigation.routerApp.on("info/overview", async (payload: unknown) => {
      const getVersion = (0, utils2.getVersion)();
      let total = 0;
      let running = 0;
      instanceTasks.getInstances().forEach((item: { status(): number }) => {
        total++;
        if (item.status() == instanceBase.default.STATUS_RUNNING) {
          running++;
        }
      });
      const options2 = {
        version: getVersion,
        daemonBrand: capability.FLYSHOP_BRAND_ID,
        capabilities: capability.FLYSHOP_CAPABILITIES,
        process: {
          cpu: process.cpuUsage().system,
          memory: process.memoryUsage().heapUsed,
          cwd: process.cwd(),
        },
        instance: {
          running: running,
          total: total,
        },
        system: (0, systemInfoModule.systemInfo)(),
        cpuMemChart: cpuStats.getSystemChartArray(),
        config: {
          language: globalConfiguration.config.language,
          uploadSpeedRate: globalConfiguration.config.uploadSpeedRate,
          downloadSpeedRate: globalConfiguration.config.downloadSpeedRate,
          maxDownloadFromUrlFileCount: globalConfiguration.config.maxDownloadFromUrlFileCount,
          portRangeStart: globalConfiguration.config.allocatablePortRange[0],
          portRangeEnd: globalConfiguration.config.allocatablePortRange[1],
          portAssignInterval: globalConfiguration.config.portAssignInterval,
          port: globalConfiguration.config.port,
          forbiddenDownloadFiles: globalConfiguration.config.forbiddenDownloadFiles,
          proxyService: (0, proxy2.redactProxyServiceConfig)(
            globalConfiguration.config.proxyService,
            dockerProxyService.getStatus()
          ),
        },
      };
      socket.response(payload, options2);
    });
    interface SettingAck extends Record<string, unknown> {
      adminCapability?: unknown;
      forbiddenDownloadFiles?: typeof globalConfiguration.config.forbiddenDownloadFiles;
      proxyService?: ProxyServiceConfig;
      restartProtectionConfig?: RestartProtectionConfig;
      terminalKeywordTriggers?: { enabled?: boolean; rules?: unknown[] };
    }
    navigation.routerApp.on("info/setting", async (payload2: unknown, ack: SettingAck) => {
      if ((0, proxy2.settingRequiresAdminCapability)(ack)) {
        try {
          (0, security.requireAdminCapability)(ack, globalConfiguration.config.adminKey);
        } catch (err) {
          return socket.responseError(payload2, err instanceof Error ? err : new Error(String(err)), {
            disablePrint: true,
          });
        }
      }
      const toText = (0, utils.toText)(ack.language);
      const toNumber = (0, utils.toNumber)(ack.uploadSpeedRate);
      const toNumber2 = (0, utils.toNumber)(ack.downloadSpeedRate);
      const toNumber3 = (0, utils.toNumber)(ack.maxDownloadFromUrlFileCount);
      const toNumber4 = (0, utils.toNumber)(ack.portRangeStart);
      const toNumber5 = (0, utils.toNumber)(ack.portRangeEnd);
      const toNumber6 = (0, utils.toNumber)(ack.portAssignInterval);
      const toNumber7 = (0, utils.toNumber)(ack.port);
      const forbiddenDownloadFiles = ack.forbiddenDownloadFiles;
      const proxyService = ack.proxyService;
      const restartProtectionConfig = ack.restartProtectionConfig;
      const restartStopMessage = ack.restartStopMessage;
      const terminalKeywordTriggers = ack.terminalKeywordTriggers;
      if (toText) {
        log.default.warn((0, i18n.$t)("TXT_CODE_66e32091"), toText);
        void i18next.changeLanguage(toText);
        fsExtra.remove(paths.LOCAL_PRESET_LANG_PATH, () => {});
        globalConfiguration.config.language = toText;
      }
      if (toNumber != null && toNumber >= 0) {
        globalConfiguration.config.uploadSpeedRate = toNumber;
      }
      if (toNumber2 != null && toNumber2 >= 0) {
        globalConfiguration.config.downloadSpeedRate = toNumber2;
      }
      if (toNumber3 != null && toNumber3 >= 0) {
        globalConfiguration.config.maxDownloadFromUrlFileCount = toNumber3;
      }
      if (toNumber4 != null && toNumber5 != null && toNumber4 < toNumber5) {
        globalConfiguration.config.allocatablePortRange = [toNumber4, toNumber5];
        globalConfiguration.config.currentAllocatablePort = toNumber4;
      }
      if (toNumber6 != null && toNumber6 > 0) {
        globalConfiguration.config.portAssignInterval = toNumber6;
      }
      if (toNumber7 && toNumber7 > 0 && toNumber7 < 65535) {
        globalConfiguration.config.port = toNumber7;
      }
      if (forbiddenDownloadFiles != null) {
        globalConfiguration.config.forbiddenDownloadFiles = forbiddenDownloadFiles;
      }
      if (proxyService) {
        const proxyService2 = globalConfiguration.config.proxyService;
        if (typeof proxyService.mode == "string" && ["disabled", "tunnel", "pool"].includes(proxyService.mode)) {
          proxyService2.mode = proxyService.mode;
        }
        if (
          typeof proxyService.defaultPolicy == "string" &&
          ["inherit", "enabled", "disabled"].includes(proxyService.defaultPolicy)
        ) {
          proxyService2.defaultPolicy = proxyService.defaultPolicy;
        }
        if (proxyService.tunnel) {
          if (proxyService.tunnel.key != null) {
            proxyService2.tunnel.key = String(proxyService.tunnel.key || "");
          }
          if (proxyService.tunnel.password != null) {
            proxyService2.tunnel.password = String(proxyService.tunnel.password || "");
          }
          if (proxyService.tunnel.server != null) {
            proxyService2.tunnel.server = String(proxyService.tunnel.server || "");
          }
          if (proxyService.tunnel.area != null) {
            proxyService2.tunnel.area = String(proxyService.tunnel.area || "");
          }
          if (proxyService.tunnel.isp != null) {
            proxyService2.tunnel.isp = Number(proxyService.tunnel.isp) || 0;
          }
          if (proxyService.tunnel.protocol != null) {
            const lowerText = String(proxyService.tunnel.protocol).toLowerCase();
            if (isProxyProtocol(lowerText)) {
              proxyService2.tunnel.protocol = lowerText;
            } else if (lowerText === "") {
              proxyService2.tunnel.protocol = undefined;
            }
          }
          if (proxyService.tunnel.minLiveSeconds != null) {
            const count = Number(proxyService.tunnel.minLiveSeconds);
            proxyService2.tunnel.minLiveSeconds =
              Number.isFinite(count) && count > 0 ? count : proxyService2.tunnel.minLiveSeconds;
          }
          if (proxyService.tunnel.maxRequestsPerMinute != null) {
            const count2 = Number(proxyService.tunnel.maxRequestsPerMinute);
            proxyService2.tunnel.maxRequestsPerMinute =
              Number.isFinite(count2) && count2 > 0 ? count2 : proxyService2.tunnel.maxRequestsPerMinute;
          }
        }
        if (proxyService.pool) {
          if (proxyService.pool.fetchBatch != null) {
            const count3 = Number(proxyService.pool.fetchBatch);
            proxyService2.pool.fetchBatch =
              Number.isFinite(count3) && count3 > 0 ? count3 : proxyService2.pool.fetchBatch;
          }
          if (proxyService.pool.targetSize != null) {
            const count4 = Number(proxyService.pool.targetSize);
            proxyService2.pool.targetSize =
              Number.isFinite(count4) && count4 > 0 ? count4 : proxyService2.pool.targetSize;
          }
          if (proxyService.pool.minAvailable != null) {
            const count5 = Number(proxyService.pool.minAvailable);
            proxyService2.pool.minAvailable =
              Number.isFinite(count5) && count5 >= 0 ? count5 : proxyService2.pool.minAvailable;
          }
          if (proxyService.pool.refreshIntervalSeconds != null) {
            const count6 = Number(proxyService.pool.refreshIntervalSeconds);
            proxyService2.pool.refreshIntervalSeconds =
              Number.isFinite(count6) && count6 > 0 ? count6 : proxyService2.pool.refreshIntervalSeconds;
          }
          if (
            proxyService.pool.provider &&
            (proxyService.pool.provider.key != null &&
              (proxyService2.pool.provider.key = String(proxyService.pool.provider.key || "")),
            proxyService.pool.provider.area != null &&
              (proxyService2.pool.provider.area = String(proxyService.pool.provider.area || "")),
            proxyService.pool.provider.isp != null &&
              (proxyService2.pool.provider.isp = Number(proxyService.pool.provider.isp) || 0),
            proxyService.pool.provider.protocol != null)
          ) {
            const lowerText2 = String(proxyService.pool.provider.protocol).toLowerCase();
            if (isProxyProtocol(lowerText2)) {
              proxyService2.pool.provider.protocol = lowerText2;
            } else if (lowerText2 === "") {
              proxyService2.pool.provider.protocol = undefined;
            }
          }
        }
        if (proxyService.autoProxyImages != null) {
          proxyService2.autoProxyImages = (function (value14: unknown) {
            const items2: unknown[] = Array.isArray(value14) ? value14 : String(value14 ?? "").split(",");
            const items: string[] = [];
            const set2 = new Set();
            const min = Math.min(items2.length, config.MAX_AUTO_PROXY_IMAGES);
            for (let num8 = 0; num8 < min; num8++) {
              const lowerText3 = String(items2[num8] ?? "")
                .trim()
                .toLowerCase();
              if (lowerText3 && !set2.has(lowerText3)) {
                set2.add(lowerText3);
                items.push(lowerText3);
              }
            }
            return items;
          })(proxyService.autoProxyImages);
        }
        if (proxyService.stats && typeof proxyService.stats == "object") {
          const stats = proxyService.stats;
          const poolState = String(stats.poolState);
          if (poolState === "ok" || poolState === "refresh_failed" || poolState === "paused") {
            proxyService2.stats.poolState = poolState;
          }
          if (stats.lastError != null) {
            proxyService2.stats.lastError = String(stats.lastError || "").slice(0, 1000);
          }
          if (stats.failures != null) {
            const count7 = Number(stats.failures);
            proxyService2.stats.failures =
              Number.isFinite(count7) && count7 >= 0 ? Math.floor(count7) : proxyService2.stats.failures;
          }
          if (stats.available != null) {
            const count8 = Number(stats.available);
            proxyService2.stats.available =
              Number.isFinite(count8) && count8 >= 0 ? Math.floor(count8) : proxyService2.stats.available;
          }
          if (stats.total != null) {
            const count9 = Number(stats.total);
            proxyService2.stats.total =
              Number.isFinite(count9) && count9 >= 0 ? Math.floor(count9) : proxyService2.stats.total;
          }
          if (stats.firstFailureAt != null) {
            const value21 = Number(stats.firstFailureAt);
            proxyService2.stats.firstFailureAt = Number.isFinite(value21) ? value21 : undefined;
          }
          if (stats.lastFailure && typeof stats.lastFailure == "object") {
            proxyService2.stats.lastFailure = cloneJson<ProxyFailureInfo>(stats.lastFailure);
          }
        }
        const status = dockerProxyService.getStatus();
        proxyService2.stats = {
          ...proxyService2.stats,
          ...status,
        };
        dockerProxyService.rebuild();
      }
      if (restartProtectionConfig) {
        const restartProtectionConfig2 = globalConfiguration.config.restartProtectionConfig;
        if (typeof restartProtectionConfig.enabled == "boolean") {
          restartProtectionConfig2.enabled = restartProtectionConfig.enabled;
        }
        if (restartProtectionConfig.timeWindowMinutes != null) {
          const count10 = Number(restartProtectionConfig.timeWindowMinutes);
          if (Number.isFinite(count10) && count10 > 0) {
            restartProtectionConfig2.timeWindowMinutes = count10;
          }
        }
        if (restartProtectionConfig.maxRestarts != null) {
          const count11 = Number(restartProtectionConfig.maxRestarts);
          if (Number.isFinite(count11) && count11 > 0) {
            restartProtectionConfig2.maxRestarts = count11;
          }
        }
      }
      if (restartStopMessage != null) {
        const trimmed = String(restartStopMessage).trim();
        if (trimmed) {
          globalConfiguration.config.restartStopMessage = trimmed;
        }
      }
      if (terminalKeywordTriggers != null) {
        const terminalKeywordTriggers2 = globalConfiguration.config.terminalKeywordTriggers;
        if (typeof terminalKeywordTriggers.enabled == "boolean") {
          terminalKeywordTriggers2.enabled = terminalKeywordTriggers.enabled;
        }
        if (Array.isArray(terminalKeywordTriggers.rules)) {
          const rules = terminalKeywordTriggers.rules;
          terminalKeywordTriggers2.rules = Array.isArray(rules)
            ? rules
                .map((item2: unknown) =>
                  (function (flag: Record<string, unknown>) {
                    if (!flag || typeof flag != "object") {
                      return null;
                    }
                    const keyword = String(flag.keyword ?? "")
                      .trim()
                      .slice(0, 160);
                    const message = String(flag.message ?? "")
                      .trim()
                      .slice(0, 1000);
                    if (!keyword || !message) {
                      return null;
                    }
                    const matchMode = set.has(String(flag.matchMode)) ? String(flag.matchMode) : "contains";
                    if (matchMode === "regex") {
                      try {
                        new RegExp(keyword);
                      } catch (err2) {
                        return null;
                      }
                    }
                    const count12 = Number(flag.cooldownSeconds);
                    const cooldownSeconds =
                      Number.isFinite(count12) && count12 >= 0 ? Math.min(3600, Math.floor(count12)) : 30;
                    return {
                      keyword: keyword,
                      message: message,
                      enabled: flag.enabled !== false,
                      matchMode: matchMode,
                      caseSensitive: Boolean(flag.caseSensitive),
                      cooldownSeconds: cooldownSeconds,
                    };
                  })(asRecord(item2))
                )
                .filter((item3: unknown) => Boolean(item3))
                .slice(0, 20)
            : [];
        }
      }
      globalConfiguration.store();
      socket.response(payload2, true);
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
