import __fly_ext_0 from "./file-system.js";
import __fly_ext_1 from "@flymanager/runtime-ports/http";
import __fly_ext_2 from "@flymanager/runtime-ports/https";
import __fly_ext_3 from "@flymanager/runtime-ports/crypto";
import __fly_ext_4 from "path";
import * as __fly_ext_5 from "socket.io";
import __fly_ext_6 from "@flymanager/runtime-ports/clock";
import __fly_ext_7 from "@flymanager/runtime-ports/random";
/**
 * daemon 引导入口（HTTP/socket.io/实例/信号）（platform 模块）。
 */
import type * as NodeHttp from "node:http";
import type * as NodeHttps from "node:https";
import type { SocketEmitter } from "@flymanager/contracts/types";

import type { Server as SocketIoServer, ServerOptions as SocketIoServerOptions } from "socket.io";

const MAX_SOCKET_MESSAGE_BYTES = 8388608;
const MAX_TLS_FILE_BYTES = 4194304;

interface FsExtraLike {
  existsSync(targetPath: string): boolean;
  chmodSync(targetPath: string, mode: number): void;
}

interface KoaContextLike {
  url?: string;
  method?: string;
  status?: number;
  body?: unknown;
  ip?: string;
  get?(field: string): string;
  set(field: string, value: string): void;
}

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_2 from "../shared/type-guards.js";
import __fly_dep_3 from "../shared/remove-trail.js";
import __fly_dep_4 from "./pty-path-frpc.js";
import __fly_dep_5 from "./global-config.js";
import __fly_dep_6 from "./i18next-translate.js";
import "../shared/completed-task-retention.js";
import "../scheduling/max-quick-install.js";
import __fly_dep_9 from "./build-missing-dependency.js";
import __fly_dep_10 from "../scheduling/steam-cmd.js";
import __fly_dep_11 from "../server/koa-app.js";
import __fly_dep_12 from "./log4js-max-log.js";
import __fly_dep_13 from "../shared/socket-packet-response.js";
import __fly_dep_14 from "../shared/runtime-metrics.js";
import __fly_dep_15 from "../server/router-navigation.js";
import __fly_dep_16 from "../files/download/download-ticket-monitor.js";
import __fly_dep_17 from "../files/download/download-session-manager.js";
import __fly_dep_18 from "../files/upload/upload-session-manager.js";
import __fly_dep_19 from "../files/manager/new.js";
import __fly_dep_20 from "../security/max-active-missions.js";
import __fly_dep_21 from "../instances/output/output-log-store.js";
import __fly_dep_22 from "../instances/lifecycle/instance-tasks.js";
import __fly_dep_23 from "../files/upload/upload-manager.js";
import __fly_dep_24 from "./daemon-package-json.js";
import __fly_dep_25 from "./i18n-module.js";
import __fly_dep_26 from "../proxies/docker-proxy-service.js";
import __fly_dep_27 from "../security/secret-configured-log.js";
import __fly_dep_28 from "../shared/handle-read-bounded.js";
import __fly_dep_29 from "../security/pqc-crypto.js";
import __fly_dep_30 from "../files/download/max-concurrent-public.js";
import __fly_dep_31 from "./http-client.js";
import __fly_dep_32 from "./process-usage.js";
import __fly_dep_33 from "./rcon-client.js";

let __fly_exp_0;
{
  const errorMessageModule = __fly_dep_0;
  const errorMessage = errorMessageModule.errorMessage;
  const asRecord = __fly_dep_2.asRecord;
  const fsExtra = __fly_ext_0 as unknown as FsExtraLike;
  const path = __fly_ext_4;
  const http = __fly_ext_1;
  const https = __fly_ext_2;
  const utils = __fly_dep_3;
  const socketIo = __fly_ext_5 as unknown as {
    Server: new (
      server: NodeHttp.Server | NodeHttps.Server,
      options?: Partial<SocketIoServerOptions>
    ) => SocketIoServer;
  };
  const paths = __fly_dep_4;
  const config = __fly_dep_5;
  const i18n = __fly_dep_6;
  const utils2 = __fly_dep_9;
  const steamCmd = __fly_dep_10;
  const koaModule = __fly_dep_11;
  const logModule = __fly_dep_12;
  const log = logModule;
  const socketBase = __fly_dep_13;
  const globalConfiguration = config.createGlobalConfiguration(__fly_ext_7);
  const socket = {
    ...socketBase,
    response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
    msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
    responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
      socketBase.responseError(session, err, options, globalConfiguration),
    error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
      socketBase.error(session, event, err, options, globalConfiguration),
  };
  const runtimeMetrics = __fly_dep_14;
  const cryptoModule = __fly_ext_3 as unknown as { timingSafeEqual(a: Buffer, b: Buffer): boolean };
  const navigationModule = __fly_dep_15;
  const ticketMonitorModule = __fly_dep_16;
  const downloadSessionModule = __fly_dep_17;
  const uploadSessionModule = __fly_dep_18;
  const fileLockModule = __fly_dep_19;
  const missionModule = __fly_dep_20;
  const outputLogStoreModule = __fly_dep_21;
  // 组合根创建共享的文件传输服务、配置、代理服务与实例任务注册表。
  const proxyModule = __fly_dep_26;
  const httpClient = __fly_dep_31.createHttpClient();
  const processUsage = __fly_dep_32.createProcessUsage();
  const rconClientFactory = __fly_dep_33.createRconClientFactory();
  const proxyService = new proxyModule.DockerProxyService(globalConfiguration, httpClient, __fly_ext_6);
  const uploadManagerService = new __fly_dep_23.UploadManager(true, __fly_ext_6, __fly_ext_7);
  const publicDownloadService = new __fly_dep_30.PublicDownloadService(httpClient);
  const instanceTasks = new __fly_dep_22.InstanceTasks(
    globalConfiguration,
    proxyService,
    httpClient,
    rconClientFactory,
    __fly_ext_6,
    __fly_ext_7
  );
  const transferServices = {
    clock: __fly_ext_6,
    random: __fly_ext_7,
    instanceTasks,
    globalConfiguration,
    proxyService,
    uploadManager: uploadManagerService,
    publicDownloadService,
    processUsage,
    ticketMonitor: new ticketMonitorModule.DownloadTicketMonitor(),
    downloadSessions: new downloadSessionModule.DownloadSessionManager(__fly_ext_7),
    uploadSessions: new uploadSessionModule.UploadSessionManager(__fly_ext_6, __fly_ext_7),
    pathLocks: new fileLockModule.FileLockCoordinator(),
    missionPassport: new missionModule.MissionPassport(),
    outputLogStore: new outputLogStoreModule.InstanceLogStore(
      outputLogStoreModule.INSTANCE_OUTPUT_LOG_DIRECTORY,
      undefined,
      globalConfiguration
    ),
  };
  const navigation = navigationModule.createNavigationRuntime(transferServices);
  const utils3 = __fly_dep_24;
  const mod7832 = __fly_dep_25;
  const utils4 = __fly_dep_27;
  const boundedFile = __fly_dep_28;
  const pqc = __fly_dep_29;
  config.setConfigSecretCodec({
    sealField: (value, context) => pqc.sealField(value, context) ?? "",
    openField: (value, context) => pqc.openField(value, context) ?? "",
  });

  __fly_exp_0 = MAX_SOCKET_MESSAGE_BYTES;

  utils3.initVersionManager();
  const version = utils3.getVersion();
  console.log(
    "\n______  _______________________  ___                                         \n___   |/  /_  ____/_  ___/__   |/  /_____ _____________ _______ _____________\n__  /|_/ /_  /    _____ \\__  /|_/ /_  __ `/_  __ \\  __ `/_  __ `/  _ \\_  ___/\n_  /  / / / /___  ____/ /_  /  / / / /_/ /_  / / / /_/ /_  /_/ //  __/  /    \n/_/  /_/  \\____/  /____/ /_/  /_/  \\__,_/ /_/ /_/\\__,_/ _\\__, / \\___//_/     \n                                                        /____/               \n________                                                                     \n___  __ \\_____ ____________ ________________                                 \n__  / / /  __ `/  _ \\_  __ `__ \\  __ \\_  __ \\                                \n_  /_/ // /_/ //  __/  / / / / / /_/ /  / / /                                \n/_____/ \\__,_/ \\___//_/ /_/ /_/\\____//_/ /_/                                 \n                                                                             \n\n + Copyright " +
      new Date().getFullYear() +
      " FlyManager\n + Version " +
      version +
      "\n"
  );
  globalConfiguration.load();
  const conf = globalConfiguration.config;
  mod7832.default.detectConfig();
  utils2.checkDependencies();
  void steamCmd.initSteamCmd(globalConfiguration, httpClient);
  proxyService.init();
  pqc.applyTlsGroupsToGlobalAgent(https);
  if (fsExtra.existsSync(paths.LOCAL_PRESET_LANG_PATH)) {
    void i18n.i18next.changeLanguage(
      boundedFile
        .readBoundedRegularFileSync(paths.LOCAL_PRESET_LANG_PATH, 4096, "Local language preset")
        .toString("utf8")
    );
  } else {
    const language = conf.language || "en_us";
    log.default.info("LANGUAGE: " + language);
    void i18n.i18next.changeLanguage(language);
  }
  log.default.info(i18n.$t("TXT_CODE_app.welcome"));

  const app = koaModule.initKoa(transferServices);

  // ---- P1-B：GET /healthz + GET /metrics（进程内观测；支持可选 token / 回环限制，不泄露敏感信息）----
  // 挂在中间件链最前面（unshift），因此：
  //   ① 不受 conf.prefix 的“非前缀路径重定向”影响：`/healthz` 与 `<prefix>/healthz` 都可访问；
  //   ② 不会被 socket.io（自定义 path）或 Koa 路由的 404 抢先处理；
  //   ③ 不触发 koa-body / 上传中间件；
  //   ④ /healthz 与 /metrics 共用访问控制：配置 FLYMANAGER_HEALTHZ_TOKEN 或仅回环（见 monitorAccessError）。
  const healthzRawPrefix = String(conf.prefix || "")
    .trim()
    .replace(/\/+$/, "");
  const healthzPaths = new Set<string>(["/healthz", "/healthz/"]);
  if (healthzRawPrefix !== "" && healthzRawPrefix !== "/") {
    healthzPaths.add(healthzRawPrefix + "/healthz");
    healthzPaths.add(healthzRawPrefix + "/healthz/");
  }
  const metricsPaths = new Set<string>(["/metrics", "/metrics/"]);
  if (healthzRawPrefix !== "" && healthzRawPrefix !== "/") {
    metricsPaths.add(healthzRawPrefix + "/metrics");
    metricsPaths.add(healthzRawPrefix + "/metrics/");
  }
  const healthzToken = String(process.env.FLYMANAGER_HEALTHZ_TOKEN || "").trim();
  const healthzAllowRemote = String(process.env.FLYMANAGER_HEALTHZ_ALLOW_REMOTE || "").trim() === "1";
  const isLoopbackAddress = (address: string): boolean => {
    const normalized = address
      .trim()
      .toLowerCase()
      .replace(/^::ffff:/, "");
    return normalized === "" || normalized === "::1" || normalized === "localhost" || normalized.startsWith("127.");
  };
  const timingSafeTextEqual = (left: string, right: string): boolean => {
    const a = Buffer.from(left, "utf8");
    const b = Buffer.from(right, "utf8");
    if (a.length !== b.length) return false;
    return cryptoModule.timingSafeEqual(a, b);
  };
  /**
   * `/healthz` 与 `/metrics` 的访问控制：
   * - 配置 FLYMANAGER_HEALTHZ_TOKEN：必须携带 `Authorization: Bearer <token>` 或 `X-Flymanager-Health-Token`；
   * - 未配置 token：仅允许回环地址；`FLYMANAGER_HEALTHZ_ALLOW_REMOTE=1` 时可放开（需自行评估网络暴露面）。
   */
  const monitorAccessError = (context: KoaContextLike): { status: number; code: string } | null => {
    if (healthzToken !== "") {
      const authorization = String(context.get?.("authorization") || "");
      const tokenHeader = String(context.get?.("x-flymanager-health-token") || "");
      const supplied = authorization.toLowerCase().startsWith("bearer ")
        ? authorization.slice(7).trim()
        : tokenHeader.trim();
      if (supplied === "" || !timingSafeTextEqual(supplied, healthzToken)) {
        return { status: 401, code: "monitor_unauthorized" };
      }
      return null;
    }
    if (healthzAllowRemote) return null;
    if (!isLoopbackAddress(String(context.ip || ""))) {
      return { status: 403, code: "monitor_remote_forbidden" };
    }
    return null;
  };
  interface RuntimeMetricsSnapshot {
    process: {
      rssBytes: number;
      heapUsedBytes: number;
      heapTotalBytes: number;
      externalBytes: number;
      uptimeSec: number;
    };
    http: {
      scope: string;
      total: number;
      errors5xx: number;
      avgMs: number;
      maxMs: number;
      p50Ms: number;
      p95Ms: number;
      slowMs: number;
      slowCount: number;
      byStatus: Record<string, number>;
    };
    errorCodes: { scope: string; total: number; counts: Record<string, number> };
  }
  const emptyRuntimeMetrics: RuntimeMetricsSnapshot = {
    process: { rssBytes: 0, heapUsedBytes: 0, heapTotalBytes: 0, externalBytes: 0, uptimeSec: 0 },
    http: {
      scope: "process-start",
      total: 0,
      errors5xx: 0,
      avgMs: 0,
      maxMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      slowMs: 1000,
      slowCount: 0,
      byStatus: {},
    },
    errorCodes: { scope: "process-start", total: 0, counts: {} },
  };
  const readHealthzRuntimeMetrics = (): RuntimeMetricsSnapshot => {
    try {
      const snapshot = runtimeMetrics.getRuntimeMetrics();
      return snapshot && typeof snapshot === "object" ? snapshot : emptyRuntimeMetrics;
    } catch {
      return emptyRuntimeMetrics;
    }
  };
  const readHealthzErrors = (): { windowSec: number; count: number } | null => {
    try {
      const metricsGetter =
        typeof logModule.getErrorMetrics === "function" ? logModule.getErrorMetrics.bind(logModule) : null;
      if (!metricsGetter) return null;
      const metrics = metricsGetter();
      if (!metrics || typeof metrics !== "object") return null;
      const rawMetrics = asRecord(metrics);
      const windowSec = Number(rawMetrics.windowSec);
      const count = Number(rawMetrics.count);
      return {
        windowSec: Number.isFinite(windowSec) && windowSec > 0 ? windowSec : 300,
        count: Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0,
      };
    } catch {
      return null;
    }
  };
  const readHealthzInstances = (): { total: number; running: number } => {
    try {
      const list = instanceTasks.getInstances();
      if (!Array.isArray(list)) return { total: 0, running: 0 };
      let running = 0;
      for (const item of list) {
        try {
          // instance-base: Instance.STATUS_RUNNING === 3
          if (item && typeof item.status === "function" && item.status() === 3) running += 1;
        } catch {
          /* best-effort: 单个实例状态异常不影响整体探针 */
        }
      }
      return { total: list.length, running };
    } catch {
      return { total: 0, running: 0 };
    }
  };
  app.middleware.unshift(async (context: KoaContextLike, next: () => Promise<void>): Promise<void> => {
    const startedAt = process.hrtime.bigint();
    const elapsedMs = (): number => Number(process.hrtime.bigint() - startedAt) / 1e6;
    const rawUrl = String(context.url || "");
    const pathOnly = rawUrl.split("?")[0]!.split("#")[0]!;
    const isHealthz = healthzPaths.has(pathOnly);
    const isMetrics = metricsPaths.has(pathOnly);
    if (!isHealthz && !isMetrics) {
      await next();
      return;
    }
    context.set("Cache-Control", "no-store");
    const accessError = monitorAccessError(context);
    if (accessError) {
      context.status = accessError.status;
      context.body = { ok: false, error: accessError.code };
      runtimeMetrics.recordHttpRequest(accessError.status, elapsedMs());
      return;
    }
    if (context.method !== "GET") {
      context.set("Allow", "GET");
      context.status = 405;
      context.body = { ok: false, error: "method_not_allowed" };
      runtimeMetrics.recordHttpRequest(405, elapsedMs());
      return;
    }
    // 统计不可用时仍然返回 ok:true + 默认 0（只用于存活探测，不因指标异常而失败）。
    const errors = readHealthzErrors() ?? { windowSec: 300, count: 0 };
    const instances = readHealthzInstances();
    if (isMetrics) {
      const body = runtimeMetrics.renderPrometheusMetrics({
        instancesTotal: instances.total,
        instancesRunning: instances.running,
        errorsWindowCount: errors.count,
      });
      runtimeMetrics.recordHttpRequest(200, elapsedMs());
      context.set("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
      context.status = 200;
      context.body = body;
      return;
    }
    runtimeMetrics.recordHttpRequest(200, elapsedMs());
    const runtime = readHealthzRuntimeMetrics();
    context.status = 200;
    context.body = {
      ok: true,
      uptimeSec: Math.max(0, Math.floor(process.uptime())),
      instances: { total: instances.total, running: instances.running },
      errors: { windowSec: errors.windowSec, count: errors.count },
      process: runtime.process,
      http: runtime.http,
      errorCodes: runtime.errorCodes,
    };
  });

  let server: NodeHttp.Server | NodeHttps.Server;
  app.on("error", () => {});
  const koaCallback = app.callback();
  const requestListener = (req: Parameters<typeof koaCallback>[0], res: Parameters<typeof koaCallback>[1]): void => {
    void koaCallback(req, res);
  };
  if (conf.ssl) {
    const options = {
      cert: boundedFile.readBoundedRegularFileSync(path.join(conf.sslPemPath), MAX_TLS_FILE_BYTES, "TLS certificate"),
      key: boundedFile.readBoundedRegularFileSync(path.join(conf.sslKeyPath), MAX_TLS_FILE_BYTES, "TLS private key"),
    };
    server = https.createServer(options, requestListener);
  } else {
    server = http.createServer(requestListener);
  }
  server.on("error", (err) => {
    log.default.error(i18n.$t("TXT_CODE_app.httpSetupError"));
    log.default.error(err);
    process.exit(1);
  });
  server.listen(conf.port, conf.ip);
  const boundIp = String(conf.ip || "").trim();
  if (boundIp === "" || boundIp === "0.0.0.0" || boundIp === "::") {
    log.default.warn(
      "[security] daemon 正在监听所有网卡（ip=" +
        JSON.stringify(conf.ip) +
        "）：远程节点 key 会以明文 ws 暴露。建议把 data/Config/global.json 的 ip 改为 127.0.0.1，或启用 ssl 并保持 whiteListPanelIp=true。"
    );
  }
  const io = new socketIo.Server(server, {
    serveClient: false,
    pingInterval: 20000,
    pingTimeout: 10000,
    cookie: false,
    path: utils.removeTrail(conf.prefix, "/") + "/socket.io",
    cors: { origin: false, methods: ["GET", "POST", "PUT", "DELETE"] },
    maxHttpBufferSize: MAX_SOCKET_MESSAGE_BYTES,
  });
  try {
    instanceTasks.loadInstances();
    log.default.info(i18n.$t("TXT_CODE_app.instanceLoad", { n: instanceTasks.getInstances().length }));
  } catch (err) {
    log.default.error(i18n.$t("TXT_CODE_app.instanceLoadError"), err);
    process.exit(-1);
  }
  try {
    fsExtra.chmodSync(paths.GOLANG_ZIP_PATH, 493);
    fsExtra.chmodSync(paths.PTY_PATH, 493);
  } catch (err) {
    log.default.error(errorMessage(err));
    log.default.error(i18n.$t("TXT_CODE_a8b245fa"));
  }
  io.on("connection", (payload) => {
    socket.addGlobalSocket(payload);
    // socket.io 的 Socket 与内部 SocketEmitter 在运行期结构一致；唯一的类型差异是
    // Socket.use() 的 next 回调参数为 Error，而 SocketEmitter 声明为 unknown。
    // 这是 socket.io 的单一互操作边界，直接保留真实 Socket（不包装），以维持
    // emit/use/on 与中间件语义，因此仅在此处做一次边界断言。
    const emitter = payload as unknown as SocketEmitter;
    navigation.navigation(emitter);
    payload.on("error", (err) => log.default.error("Connection(): Socket.io Error:", err));
    payload.on("disconnect", () => {
      socket.delGlobalSocket(payload);
      instanceTasks.stopAllForwards(payload);
      for (const name of payload.eventNames()) payload.removeAllListeners(name);
    });
  });
  process.on("uncaughtException", (err) => {
    log.default.error("Error: UncaughtException:", err, err?.stack || "");
  });
  process.on("unhandledRejection", (err, promise) => {
    log.default.error("Error: UnhandledRejection:", err, (err instanceof Error && err.stack) || "", promise);
  });
  log.default.info("----------------------------");
  log.default.info(i18n.$t("TXT_CODE_app.started"));
  log.default.info(i18n.$t("TXT_CODE_app.doc"));
  let hostLine = i18n.$t("TXT_CODE_app.host", { port: conf.port });
  if (conf.ssl) hostLine = hostLine.replace("http", "https");
  log.default.info(hostLine);
  log.default.info(i18n.$t("TXT_CODE_app.configPathTip", { path: "" }));
  log.default.info(i18n.$t("TXT_CODE_app.password", { key: utils4.secretConfiguredLogValue(conf.key) }));
  log.default.info(i18n.$t("TXT_CODE_app.passwordTip"));
  log.default.info(i18n.$t("TXT_CODE_app.exitTip"));
  log.default.info("----------------------------");
  console.log("");

  let shuttingDown = false;
  let flushTimer: ReturnType<typeof setInterval> | null = null;
  async function shutdown(signal: string, force = true, exitCode = 0): Promise<void> {
    if (shuttingDown) {
      log.default.warn(i18n.$t("TXT_CODE_6f862823"));
      return;
    }
    try {
      log.default.warn(i18n.$t("TXT_CODE_4ffdc91d", { signal }));
      shuttingDown = true;
      if (flushTimer) {
        clearInterval(flushTimer);
        flushTimer = null;
      }
      const preserveDocker = (() => {
        const value = String(process.env.FLYMANAGER_KEEP_DOCKER_ON_EXIT || "")
          .trim()
          .toLowerCase();
        return !value || !["0", "false", "no", "off"].includes(value);
      })();
      if (preserveDocker) {
        log.default.warn(
          "FLYMANAGER_KEEP_DOCKER_ON_EXIT is enabled. Docker instances will be detached and kept running during daemon shutdown."
        );
      }
      await instanceTasks.exit({ force, preserveDocker, reason: "daemon " + signal });
      await uploadManagerService.exit();
      log.default.info(i18n.$t("TXT_CODE_dff680b7"));
      process.exit(exitCode);
    } catch (err) {
      log.default.error(err);
      process.exit(exitCode || -1);
    }
  }
  for (const signal of ["SIGTERM", "SIGINT", "SIGQUIT"]) {
    process.on(signal, () => {
      void shutdown(signal);
    });
  }
  process.stdin.on("data", (payload: Buffer) => {
    if (payload.toString().replace("\n", "").replace("\r", "").trim().toLowerCase() === "exit") {
      void shutdown("exit");
    }
  });
}
const __fly_api = {
  MAX_SOCKET_MESSAGE_BYTES: __fly_exp_0,
};
export default __fly_api;
