import type * as NodeChildProcessTypes from "node:child_process";
import type * as NodeCryptoTypes from "node:crypto";
import type * as NodeDnsPromisesTypes from "node:dns/promises";
import type * as NodeEventsTypes from "node:events";
import type * as NodeFsTypes from "node:fs";
import type * as NodeFsPromisesTypes from "node:fs/promises";
import type * as NodeHttpTypes from "node:http";
import type * as NodeHttpsTypes from "node:https";
import type * as NodeNetTypes from "node:net";
import type * as NodeOsTypes from "node:os";
import type * as NodePathTypes from "node:path";
import type * as NodeReadlineTypes from "node:readline";
import type * as NodeStreamTypes from "node:stream";
import type * as NodeStreamPromisesTypes from "node:stream/promises";
import type * as NodeUtilTypes from "node:util";

/**
 * daemon TS 工程的共享类型。
 *
 * 模块标识符使用语义化 specifier：`<分类>/<模块名>`（如 `shared/sleep-format-time`）。
 * 模块间使用原生 ESM 静态 import；本文件只保留跨模块共享的领域/接口类型。
 */

/**
 * 隔离测试加载器的返回类型：按模块 specifier 加载原生 ESM API 对象。
 * 调用点用显式泛型 `loader<T>(spec)` 声明导出形状；默认返回 `unknown`，禁止退回 any。
 * 类型锁见 src/tests/test-loader.contract.test.ts。
 */
export type IsolatedTestLoader = {
  <T = unknown>(spec: string): T;
};

/** 隔离测试加载器缓存中的模块条目。 */
export interface ModuleLike {
  id: string;
  exports: unknown;
  loaded: boolean;
}

/** 每个 src/<分类>/<模块名>.ts 的导出形式（兼容历史 this 绑定）。 */
export type ModuleExports = Record<string, unknown>;

/** 运行时配置。 */
export interface RuntimeConfig {
  entry: string;
}

/** `instances/lifecycle/base-command` 的运行时形状（命令基类）。 */
export interface CommandBaseClass {
  new (info: unknown): Record<string, unknown>;
}

export interface CommandBaseModule {
  __esModule?: boolean;
  default: CommandBaseClass;
}

/** 运行时 CLI 解析结果（runtime.parseArgv 的公共契约）。 */
export interface CliOptions {
  help: boolean;
  noChdir: boolean;
  cwd?: string;
  releaseRoot?: string;
  entry?: string;
  positional: string[];
}

/** @deprecated 兼容旧版清单结构；daemon 运行时不再读取 manifest.json。 */
export interface ManifestModuleEntry {
  group?: string;
  category?: string;
  file?: string;
  external?: string;
}

export interface Manifest {
  entry: number;
  modules: Record<string, ManifestModuleEntry>;
  externals: Record<string, string>;
}

/* ------------------------------------------------------------------------ *
 * 领域类型：实例配置 / 文件管理 / 代理。
 *
 * 这些接口描述 daemon 运行时实际读写的数据结构，字段与默认配置类
 * （src/instances/lifecycle/instance-module.ts）及落盘 JSON（data/InstanceConfig/*.json）
 * 保持同步。历史配置可能缺字段，读取侧仍以默认值/`||=` 兜底；因此条目型
 * 子结构（DockerOptions/ProxyConfig）字段允许缺省，未知扩展字段由索引签名兜底。
 * ------------------------------------------------------------------------ */

/** PTY/终端选项（实例配置 `terminalOption`）。 */
export interface TerminalOption {
  /** 是否保留 ANSI 颜色。 */
  haveColor: boolean;
  /** 是否使用 PTY；false 时走普通管道。 */
  pty: boolean;
  /** PTY 列数。 */
  ptyWindowCol: number;
  /** PTY 行数。 */
  ptyWindowRow: number;
}

/** 自动重启保护运行时状态（实例配置 `eventTask.restartProtection`）。 */
export interface RestartProtectionState {
  enabled: boolean;
  /** 最近重启时间戳（毫秒），长度上限见 MAX_RESTART_HISTORY_ENTRIES。 */
  restartHistory: number[];
  protectionTriggered: boolean;
  triggeredAt: number | undefined;
  totalRestarts: number;
}

/** 实例事件/自动任务配置（实例配置 `eventTask`）。 */
export interface EventTaskConfig {
  autoStart: boolean;
  autoRestart: boolean;
  /** 最大自动重启次数；-1 表示不限。 */
  autoRestartMaxTimes: number;
  ignore: boolean;
  restartProtection: RestartProtectionState;
}

/** 全局重启保护配置（`config.restartProtectionConfig`）。 */
export interface RestartProtectionConfig {
  enabled: boolean;
  timeWindowMinutes: number;
  maxRestarts: number;
}

/** 重启保护配置的局部覆盖参数（`getRestartProtectionConfig` 等入参）。 */
export type RestartProtectionOverrides = Partial<RestartProtectionConfig>;

/** 实例 ping 配置（`pingConfig`）。 */
export interface PingConfig {
  ip: string;
  port: number;
  /** 1=Java Edition 协议探测。 */
  type: number;
}

/** 附加服务配置（`extraServiceConfig`，frp 隧道）。 */
export interface ExtraServiceConfig {
  openFrpTunnelId: string;
  openFrpToken: string;
  isOpenFrp?: boolean;
}

/**
 * Docker 容器配置（实例配置 `docker`）。
 *
 * 条目型字段沿用面板下发的字符串表达式（与 docker 适配层解析格式一致）：
 * - ports：`host:container/proto`（可选 `ip:host:container/proto`）
 * - extraVolumes：`hostPath:containerPath`
 * - env：`KEY=VALUE`
 * - labels：`key=value`
 * - devices：`hostPath|containerPath|permissions`
 * - deviceReadBps/deviceWriteBps：`path:rate`（如 `/dev/sda:1mb`）
 */
export interface DockerOptions {
  updateCommandImage?: string | undefined;
  containerName?: string | undefined;
  image?: string | undefined;
  ports?: string[] | undefined;
  extraVolumes?: string[] | undefined;
  memory?: number | undefined;
  memorySwap?: number | undefined;
  memorySwappiness?: number | undefined;
  networkMode?: string | undefined;
  networkAliases?: string[] | undefined;
  cpusetCpus?: string | undefined;
  cpuUsage?: number | undefined;
  maxSpace?: number | undefined;
  io?: number | undefined;
  network?: number | undefined;
  workingDir?: string | undefined;
  env?: string[] | undefined;
  changeWorkdir?: boolean | undefined;
  labels?: string[] | undefined;
  capAdd?: string[] | undefined;
  capDrop?: string[] | undefined;
  devices?: string[] | undefined;
  privileged?: boolean | undefined;
  uploadSpeedLimit?: number | undefined;
  downloadSpeedLimit?: number | undefined;
  gpuEnabled?: boolean | undefined;
  gpuCount?: number | undefined;
  gpuDeviceIds?: string[] | undefined;
  gpuDriver?: string | undefined;
  deviceReadBps?: string[] | undefined;
  deviceWriteBps?: string[] | undefined;
  isResetDockerCfg?: boolean | undefined;
}

/** 实例代理可用的协议。 */
export type ProxyProtocol = "http" | "https" | "socks4" | "socks5";

/** 自定义代理服务器配置（`proxy.customProxy`）。 */
export interface CustomProxyConfig {
  /** `host:port` 或带协议的完整地址。 */
  server: string;
  protocol: ProxyProtocol | undefined;
  username: string;
  password: string;
}

/** 实例级代理配置（实例配置 `proxy`）。 */
export interface ProxyConfig {
  /** 代理策略（inherit/disabled/自定义等，随面板版本演进，故为字符串）。 */
  policy: string;
  customProxy: CustomProxyConfig;
  noProxy: string;
}

/** 实例进程类型（各类配置/启动/容器分支的稳定取值）。 */
export type InstanceProcessType = "general" | "docker" | "node" | "standard" | "universal";

/**
 * 实例配置。
 *
 * 与默认配置类字段一一对应；开放索引签名已移除，面板/插件扩展字段必须显式建模。
 */

/** 受信任文件属主（chown 目标）。 */
export interface FileOwner {
  uid: number;
  gid: number;
}

export interface InstanceConfig {
  nickname: string;
  startCommand: string;
  stopCommand: string;
  cwd: string;
  /** 输入编码（iconv-lite）。 */
  ie: string;
  /** 输出编码（iconv-lite）。 */
  oe: string;
  createDatetime: number;
  lastDatetime: number;
  /** 实例类型（`Instance.TYPE_*`）。 */
  type: string;
  tag: string[];
  endTime: number;
  /** 允许同时分配的实例数（1-100）。 */
  assignmentLimit: number;
  fileCode: string;
  /** `general` | `docker`。 */
  processType: InstanceProcessType;
  updateCommand: string;
  runAs: string;
  /** 1=LF，2=CRLF（历史语义：等于 2 时用 `\r\n`）。 */
  crlf: number;
  category: number;
  basePort: number;
  enableRcon: boolean;
  rconPassword: string;
  rconPort: number;
  rconIp: string;
  /** 面板快捷命令；内容由面板定义，daemon 仅透传，故为键值记录数组。 */
  actionCommandList: Record<string, unknown>[];
  terminalOption: TerminalOption;
  eventTask: EventTaskConfig;
  docker: DockerOptions;
  pingConfig: PingConfig;
  extraServiceConfig: ExtraServiceConfig;
  proxy: ProxyConfig;
  isSuspended: boolean;
  suspendedAt: number;
  suspendedBy: string;
  suspendReason: string;
  commercePaymentHold: boolean;
  polarisReviewHold: boolean;
  commercePaymentHoldReason: string;
  commercePaymentHoldAt: number;
  renameUsed: boolean;
  _packageDNA: Record<string, unknown>;
}

/** 实例运行时信息（实例 `info`）。 */
export interface InstanceInfo {
  mcPingOnline: boolean;
  currentPlayers: number;
  maxPlayers: number;
  version: string;
  /** 文件上传/压缩占用的锁计数。 */
  fileLock: number;
  playersChart: unknown[];
  openFrpStatus: boolean;
  latency: number;
  allocatedPorts: Array<number | { host: string | number; container: number; protocol: string }>;
  cpuUsage?: number | undefined;
  rxBytes?: number | undefined;
  txBytes?: number | undefined;
  memoryUsagePercent?: number | undefined;
  readBytes?: number | undefined;
  writeBytes?: number | undefined;
  dockerHealth?: unknown;
  idleNetMs?: number | undefined;
}

/** 文件管理列表项（`FileManager.list()` 的元素）。 */
export interface FileInfo {
  name: string;
  /** 1=文件，0=目录（历史协议沿用数字，故用 number 而非字面量联合）。 */
  type: number;
  size: number;
  /** `lstat.atime` 的字符串形式（历史字段名 time）。 */
  time: string;
  /** 权限低 3 位（八进制）。 */
  mode: number;
  downloadable: boolean;
}

/** `FileManager.list()` 的分页返回。 */
export interface FileListResult {
  items: FileInfo[];
  page: number;
  pageSize: number;
  total: number;
  absolutePath: string;
}

/** 上传写入器对上传管理器/路由暴露的公共状态面（避免 manager 反向依赖具体写入器模块）。 */
export interface UploadWriterHandle {
  instanceUuid: string;
  cwd: string;
  filename: string;
  size: number;
  unzip: boolean;
  zipCode: string;
  path: string;
  trustedOwner: unknown;
  accessGrantUuid?: AccessGrantUuid | undefined;
  id?: string | undefined;
  stopToken?: UploadStopToken | undefined;
  resumeToken?: UploadResumeToken | undefined;
  received: Array<{ start: number; end: number }>;
  lastUpdate: number;
  readonly leaseExpiresAt: number;
  isLeaseActive(now?: number): boolean;
  assertActiveLease(now?: number): Promise<void>;
  renewLease(value: unknown): Promise<void>;
  ownsMission(instanceUuid: string, capability: unknown): boolean;
  matchesAccessGrant(value: unknown): boolean;
  markAccessGrantRevoked(): boolean;
  init(): Promise<void>;
  write(offset: number, chunk: Buffer): Promise<void>;
  done(): Promise<void>;
  stop(): Promise<void>;
  getAffectedPaths(): string[];
  writeFromHandle(
    sourceHandle: {
      read(buffer: Buffer, offset: number, length: number, position: number): Promise<{ bytesRead: number }>;
    },
    offset: number,
    length: number,
    unknownArg?: unknown
  ): Promise<void>;
}

/** 代理服务取源类型。 */
export type ProxySourceType = "pool" | "tunnel";

/** 代理提供商/隧道凭据配置（`proxyService.pool.provider` / `tunnel`）。 */
export interface ProxyCredentialsConfig {
  key: string;
  area: string;
  isp: number;
  protocol: ProxyProtocol | undefined;
}

/** 代理池配置（`config.proxyService.pool`）。 */
export interface ProxyPoolConfig {
  fetchBatch: number;
  targetSize: number;
  minAvailable: number;
  refreshIntervalSeconds: number;
  provider: ProxyCredentialsConfig;
}

/** 代理隧道配置（`config.proxyService.tunnel`）。 */
export interface ProxyTunnelConfig extends ProxyCredentialsConfig {
  password: string;
  server: string;
  minLiveSeconds: number;
  maxRequestsPerMinute: number;
}

/** 池查询任务记录（`proxyService.stats.tasks`，由 providers 的 /query 结果归一化）。 */
export interface ProxyTaskRecord {
  taskId: string;
  /** 任务下代理的 `host:port` 列表。 */
  ips: string[];
  deadline: number | undefined;
}

/** 代理池失败快照（`stats.lastFailure`）。 */
export interface ProxyFailureInfo {
  failedAt: number;
  firstFailedAt: number | undefined;
  consecutiveFailures: number;
  message: string;
}

/** 代理池统计（`config.proxyService.stats` 及服务 status 的公共部分）。 */
export interface ProxyServiceStats {
  available: number;
  assigned: number;
  failures: number;
  total: number;
  mode: string;
  poolState: string;
  lastFetchedAt: number | undefined;
  lastQueryAt: number;
  lastError: string | undefined;
  firstFailureAt: number | undefined;
  lastFailure: ProxyFailureInfo | undefined;
  tasks: ProxyTaskRecord[];
}

/** 全局代理服务配置（`config.proxyService`）。 */
export interface ProxyServiceConfig {
  mode: string;
  defaultPolicy: string;
  autoProxyImages: string[];
  tunnel: ProxyTunnelConfig;
  pool: ProxyPoolConfig;
  stats: ProxyServiceStats;
}

/** 代理池记录（`DockerProxyService.pool` 的元素）。 */
/** 代理池记录状态；与 provider/service 写入的稳定取值一一对应。 */
export type ProxyRecordStatus = "available" | "assigned" | "failed" | "quarantined" | "expired";

export interface ProxyRecord {
  id: ProxyId;
  /** `host:port`。 */
  server: string;
  proxyIp?: string | undefined;
  /** 记录失效时间（毫秒时间戳）。 */
  deadline?: number | undefined;
  expiresAt?: number | undefined;
  fetchedAt: number;
  taskId?: string | undefined;
  assignedInstances: string[];
  consecutiveFailures: number;
  status: ProxyRecordStatus;
  createdAt: number;
  lastCheckedAt?: number | undefined;
  lastSuccessAt?: number | undefined;
  lastError?: string | undefined;
  assignedTo?: string | undefined;
  lastUsedAt?: number | undefined;
}

/** 品牌类型工具：用名义标记区分语义不同但底层结构相同的值。 */
export type Brand<T, Name extends string> = T & { readonly __brand: Name };

/** 代理记录 ID：与实例 UUID、任务 ID 等字符串名义区分。 */
export type ProxyId = Brand<string, "ProxyId">;

/** 异步任务 ID：与代理记录 ID、实例 UUID 等字符串名义区分。 */
export type TaskId = Brand<string, "TaskId">;

/** 实例 UUID：与代理记录 ID、任务 ID 等字符串名义区分。 */
export type InstanceUuid = Brand<string, "InstanceUuid">;

/** 授权码 UUID：上传/下载/任务通行证的授权标识。 */
export type AccessGrantUuid = Brand<string, "AccessGrantUuid">;

/** 上传/下载会话 ID。 */
export type SessionId = Brand<string, "SessionId">;

/** 上传停止令牌 / 恢复令牌：两种用途分开建模，避免互相替换。 */
export type UploadStopToken = Brand<string, "UploadStopToken">;
export type UploadResumeToken = Brand<string, "UploadResumeToken">;

/** 统一错误码字面量联合（`shared/app-error` 的 `AppError.code` 取值域）。 */
export type AppErrorCode =
  | "UPLOAD_INVALID_LEASE"
  | "UPLOAD_LEASE_EXPIRED"
  | "UPLOAD_INVALID_NAME"
  | "UPLOAD_MISSING_CAPABILITY"
  | "UPLOAD_ACCESS_REVOKED"
  | "UPLOAD_NAME_EXISTS"
  | "UPLOAD_INVALID_DESTINATION"
  | "UPLOAD_NOT_OPENED"
  | "UPLOAD_SHORT_READ"
  | "UPLOAD_WRITE_FAILED"
  | "PROXY_INVALID_ENDPOINT"
  | "PROXY_CONNECT_TIMEOUT"
  | "PROXY_SOCKS5_RESPONSE_TIMEOUT"
  | "PROXY_SOCKS4_CONNECT_FAILED"
  | "PROXY_SOCKS4_RESPONSE_TIMEOUT"
  | "PROXY_SOCKS5_AUTH_METHOD_UNSUPPORTED"
  | "PROXY_SOCKS5_CREDENTIALS_TOO_LONG"
  | "PROXY_SOCKS5_AUTH_FAILED"
  | "PROXY_TARGET_HOST_TOO_LONG"
  | "PROXY_SOCKS5_CONNECT_FAILED"
  | "PROXY_HTTP_CONNECT_FAILED"
  | "PROXY_HTTP_RESPONSE_TIMEOUT"
  | "INSTANCE_GLOBAL_CONFIG_INVALID"
  | "INSTANCE_UUID_EMPTY"
  | "INSTANCE_ALREADY_EXISTS"
  | "INSTANCE_NOT_STOPPED"
  | "INSTANCE_NOT_IN_MEMORY"
  | "INSTANCE_NOT_FOUND"
  | "SCHEDULE_INVALID_DELAY"
  | "SCHEDULE_INVALID_INPUT"
  | "SCHEDULE_INVALID_INSTANCE_UUID"
  | "SCHEDULE_INVALID_NAME"
  | "SCHEDULE_INVALID_TIME"
  | "SCHEDULE_INVALID_TYPE"
  | "SCHEDULE_INVALID_COUNT"
  | "SCHEDULE_INVALID_ACTIONS"
  | "SCHEDULE_INVALID_ACTION"
  | "SCHEDULE_ACTION_TOO_LARGE"
  | "SCHEDULE_EXEC_LIMIT"
  | "SCHEDULE_LIMIT_EXCEEDED"
  | "SCHEDULE_DUPLICATE"
  | "SCHEDULE_INVALID_INTERVAL"
  | "SCHEDULE_INVALID_TIME_FORMAT"
  | "SCHEDULE_CREATE_FAILED"
  | "FILE_INVALID_REQUEST"
  | "FILE_NO_FILE"
  | "FILE_TASK_NOT_FOUND"
  | "FILE_INSTANCE_NOT_FOUND"
  | "FILE_NAME_INVALID"
  | "FILE_DESTINATION_INVALID"
  | "FILE_FORBIDDEN_DOWNLOAD"
  | "FILE_EMPTY_UPLOAD"
  | "FILE_STOP_TOKEN_INVALID"
  | "FILE_WRITER_RENEWAL_REJECTED"
  | "FILE_ACCESS_GRANT_MISMATCH"
  | "FILE_UPLOAD_TOKEN_INVALID"
  | "PROXY_PROVIDER_RESPONSE_INVALID"
  | "PROXY_PROVIDER_KEY_EMPTY"
  | "PROXY_PROVIDER_EMPTY_RESPONSE"
  | "PROXY_PROVIDER_ERROR"
  | "PROXY_PROVIDER_NO_IPS"
  | "PROXY_PROVIDER_REQUEST_FAILED"
  | "PROXY_VALIDATION_ALL_FAILED"
  | "PROXY_POOL_EMPTY"
  | "PROXY_POOL_REFRESH_FAILED"
  | "PROXY_EXTERNAL_CONNECT_FAILED"
  | "PROXY_TUNNEL_ADDRESS_MISSING"
  | "PROXY_TLS_CONNECT_FAILED"
  | "PROXY_TLS_CONNECT_TIMEOUT"
  | "CHECK_NAME_IMAGE_ERROR"
  | "DOCKER_MODULE_ERROR"
  | "DOCKER_PROCESS_ADAPTERS_ERROR"
  | "TENANT_PROXY_CREDENTIALS_ERROR"
  | "FILE_EVENTS_ERROR"
  | "IS_UPLOAD_REQUEST_ERROR"
  | "POLARIS_PREPARE_PUBLISH_ERROR"
  | "ARCHIVE_CODEC_ERROR"
  | "DNS_MAX_PUBLIC_ERROR"
  | "DOWNLOAD_SESSION_MANAGER_ERROR"
  | "RESOLVE_DOWNLOAD_ACCESS_ERROR"
  | "FILE_ARCHIVE_OPS_ERROR"
  | "FILE_DELETE_OPS_ERROR"
  | "FILE_FORBIDDEN_OPS_ERROR"
  | "FILE_MANAGER_ERROR"
  | "WINDOWS_GET_MANAGER_ERROR"
  | "MAX_TRACKED_UPLOAD_ERROR"
  | "MAX_UPLOAD_BYTES_ERROR"
  | "UPLOAD_MANAGER_ERROR"
  | "UPLOAD_SESSION_MANAGER_ERROR"
  | "INSTALL_COMMAND_ERROR"
  | "RCON_SEND_COMMAND_ERROR"
  | "RESTART_POLL_INTERVAL_ERROR"
  | "UPDATE_ACTION_ERROR"
  | "INSTANCE_CONTROL_OPS_ROUTES_ERROR"
  | "INSTANCE_CONTROL_QUERY_ROUTES_ERROR"
  | "INSTANCE_CONTROL_ROUTES_ERROR"
  | "INSTANCE_BASE_ERROR"
  | "INSTANCE_ISOLATION_ERROR"
  | "PRESET_COMMAND_MANAGER_ERROR"
  | "START_ERROR_PROCESS_ERROR"
  | "STARTUP_ERROR_ASSERT_ERROR"
  | "MAX_STREAM_LISTENER_ERROR"
  | "OUTPUT_LOG_STORE_ERROR"
  | "PTY_PROCESS_ADAPTER_ERROR"
  | "BUILD_MISSING_DEPENDENCY_ERROR"
  | "I18N_DICTIONARY_ERROR"
  | "JSON_YML_TOML_ERROR"
  | "PREPARE_PRIVATE_LOG_ERROR"
  | "TEXT_STORAGE_ERROR"
  | "DOCKER_PROXY_PROVIDER_ERROR"
  | "SOCKET_ERROR"
  | "RUNTIME_ERROR"
  | "MAX_QUICK_INSTALL_ERROR"
  | "STEAM_CMD_ERROR"
  | "AUTH_MIDDLEWARE_ERROR"
  | "DAEMON_ADMIN_CAPABILITY_ERROR"
  | "DNS_PRIVATE_CONTROL_ERROR"
  | "MAX_ACTIVE_MISSIONS_ERROR"
  | "MAX_STREAM_LEASE_ERROR"
  | "PQC_CRYPTO_ERROR"
  | "STREAM_ROUTES_ERROR"
  | "URL_DNS_ERROR"
  | "CIRCULAR_BUFFER_ERROR"
  | "COMMAND_STRING_TO_ERROR"
  | "COMPLETED_TASK_RETENTION_ERROR"
  | "GET_LINUX_SYSTEM_ERROR"
  | "HANDLE_READ_BOUNDED_ERROR"
  | "IS_EMPTY_TO_ERROR"
  | "READ_BOUNDED_DESCRIPTOR_ERROR"
  | "SERVICE_NOT_CONFIGURED";

/** 品牌化错误码：`AppError.code` 使用该类型，避免与普通字符串在类型层混用。 */
export type ErrorCode = AppErrorCode;

/** `files/manager/file-archive-ops` 的 fs 最小面。 */
export interface FileArchiveFsLike {
  existsSync(target: string): boolean;
  statSync(target: string): { size: number };
  readdirSync(target: string): string[];
  lstatSync(target: string): { isSymbolicLink(): boolean; isDirectory(): boolean; size: number };
}

/** `files/manager/file-archive-ops` 的 path 最小面。 */
export interface FileArchivePathLike {
  join(...parts: string[]): string;
  basename(target: string): string;
}

/** `files/manager/file-archive-ops` 的归档编解码面。 */
export interface FileArchiveCodecLike {
  decompress(path: string, dest: string, options: unknown, owner: unknown): Promise<unknown>;
  compress(
    path: string,
    items: string[],
    code: string,
    options: { allowDirectories: boolean; trustedOwner: unknown }
  ): Promise<unknown>;
}

/** 归档操作上下文（由 FileManager 注入，保持原有依赖与校验语义）。 */
export interface FileArchiveOpsContext {
  fs: FileArchiveFsLike;
  path: FileArchivePathLike;
  archive: FileArchiveCodecLike;
  getMaxZipFileSize(): number;
  translate(key: string, options?: Record<string, unknown>): string;
  check(value: string): boolean;
  checkPath(value: string): boolean;
  toAbsolutePath(value: string): string;
  assertSafeTree(targetPath: string): void;
  isAbsolutePathForbidden(value: string): boolean;
  getFileCode(): string | undefined;
  getTrustedOwner(): unknown;
}

/** `files/manager/file-archive-ops` 对外方法面。 */
export interface FileArchiveOpsLike {
  zipFileCheck(targetPath: string): void;
  unzip(value: string, target: string, code?: string): Promise<unknown>;
  zip(value: string, items: string[], code?: string): Promise<unknown>;
}

/** 代理可用性探测结果（可辨识联合：`ok` 为判别字段；失败时可带统一错误码）。 */
export type ProxyValidationResult =
  { ok: true; reason?: never; code?: never } | { ok: false; reason?: string; code?: AppErrorCode };

/** 实例镜像更新检查结果（可辨识联合：状态决定是否携带镜像 ID）。 */
export type InstanceImageUpdateResult =
  | { status: "not_applicable" | "unknown" }
  | { status: "current" | "available"; currentImageId?: string; latestImageId?: string };

/** 代理可用性探测入参（`connectProxy`/`testProxyServer`）。 */
export interface ProxyValidationRequest {
  proxyId?: ProxyId;
  server: string;
  protocol: ProxyProtocol;
  username: string;
  password: string;
  testUrl: string;
  timeoutMs: number;
}

/** 实例状态/类型常量（`instances/lifecycle/instance-base` 默认导出的静态成员）。 */
export interface InstanceBaseStatic {
  TYPE_UNIVERSAL: string;
  TYPE_MINECRAFT_JAVA: string;
  TYPE_MINECRAFT_BEDROCK: string;
  STATUS_BUSY: number;
  STATUS_STOP: number;
  STATUS_STOPPING: number;
  STATUS_STARTING: number;
  STATUS_RUNNING: number;
}

/** `instances/lifecycle/instance-base` 模块导出面（默认导出 + 常量，兼容 __esModule 互操作）。 */
export type InstanceBaseModule = InstanceBaseStatic & {
  __esModule?: boolean;
  default: InstanceBaseStatic;
};

/** 实例的生命周期任务管理器（`lifeCycleTaskManager`）。 */
export interface InstanceLifeCycleTaskManager {
  registerLifeCycleTask(task: unknown): void;
  execLifeCycleTask(phase: number): void;
  clearLifeCycleTask(): void;
}

/** 实例正在进行的异步任务（安装/更新/启动错误恢复等）。 */
export interface InstanceAsyncTask {
  stop(value: InstanceLike): Promise<unknown>;
  start?(): Promise<unknown>;
  wait?(): Promise<unknown>;
}

/**
 * 命令/生命周期处理器看到的实例对象（daemon 内部 `Instance` 的最小公共面）。
 *
 * 命令类（install/start/stop/kill/update/...）通过 `exec(value)` 接收实例；
 * 这里显式列出实际使用的成员，避免整个参数退化为 `any`。
 */
/** 实例身份、配置与运行状态（InstanceLike 的组合部件）。 */
export interface InstanceIdentity {
  instanceUuid: InstanceUuid;
  config: InstanceConfig;
  info: InstanceInfo & { runtimeStatus?: unknown };
  instanceStatus: number;
  status(value?: number): number;
  startCount: number;
  autoRestartCount: number;
  startTimestamp: number;
}

/** 实例运行控制与事件面（InstanceLike 的组合部件）。 */
export interface InstanceRuntime {
  /** 子进程/容器适配器（start 之后才有）。 */
  process?:
    | {
        destroy(): void;
        kill(signal?: string): unknown;
        write(data: string | Buffer): void;
        resize?(w: number, h: number): void;
      }
    | undefined;
  /** 正在进行的异步任务（安装/更新等）。 */
  asynchronousTask?: InstanceAsyncTask | undefined;
  lifeCycleTaskManager: InstanceLifeCycleTaskManager;
  setLock(lock: boolean): void;
  println(level: string, message: string): void;
  failure(err: unknown): never;
  started(proc: unknown): void;
  absoluteCwdPath(): string;
  hasCwdPath(): boolean;
  generateEnv(): NodeJS.ProcessEnv;
  parseTextParams(text: string): string;
  getCrlfValue(): string;
  once(event: string, listener: () => void): void;
  resetConfigWithoutDocker(): void;
  parameters(config: Record<string, unknown>, apply?: boolean): void;
  print(text: unknown): void;
  resetPingInfo(): void;
  ignoreEventTaskOnce(): void;
  getRestartProtectionStatus(value?: RestartProtectionOverrides): unknown;
  resetRestartProtection(value?: RestartProtectionOverrides, silent?: { silent?: boolean }): void;
  releaseResources(): void;
  execPreset(action: string, value?: unknown): Promise<unknown>;
  forceExec(value: unknown): Promise<unknown>;
  /** 子类/实例可选：执行默认进程（PTY/Docker 恢复用）。 */
  forceExecDefault?(): Promise<unknown>;
  detachProcess(reason?: string): Promise<void>;
  destroy(): Promise<void> | void;
  watchers: Map<string, unknown>;
  setPreset(name: string, value: unknown): void;
  clearPreset(): void;
}

/** 组合根注入到实例的端口集合（InstanceLike 的组合部件）。 */
export interface InstanceInjectedServices {
  /** 组合根注入的出站 HTTP 客户端（仅需要下载的安装路径使用）。 */
  httpClient?: HttpClientPort | undefined;
  /** 组合根注入的 RCON 客户端工厂（仅启用 RCON 的实例使用）。 */
  rconClientFactory?: RconClientFactoryPort | undefined;
  /** 组合根注入的 Docker 代理解析器（仅 Docker 启动路径使用）。 */
  dockerProxyService?:
    | {
        resolveForInstance(value: unknown): Promise<{
          url: string;
          protocol: string;
          noProxy: string;
          credentials?: { username: string; password: string };
        } | null>;
      }
    | undefined;
}

/** 实例的组合能力面：由身份、运行控制、注入服务三个部件组成。 */
export interface InstanceLike extends InstanceIdentity, InstanceRuntime, InstanceInjectedServices {}

/** 终端关键字触发规则（`config.terminalKeywordTriggers.rules` 归一化后的形态）。 */
export interface TerminalKeywordTrigger {
  keyword: string;
  message: string;
  enabled: boolean;
  /** `contains` | `equals` | `regex`。 */
  matchMode: string;
  caseSensitive: boolean;
  cooldownSeconds: number;
}

/** socket.io 兼容的最小 Socket 面（daemon 内部协议/中间件/路由共用）。 */
export interface SocketLike {
  id: string;
  emit(event: string, data: unknown): void;
  handshake?: { address?: string };
  disconnect?(close?: boolean): void;
  on?(event: string, listener: (...args: unknown[]) => void): void;
}

/** 路由/协议层的 session（Response 实例）最小结构。 */
export interface SocketSession {
  uuid?: string | null;
  event?: string | null;
  socket: SocketLike;
  session?: Record<string, unknown>;
  data?: unknown;
}

/** 路由事件的 ack 载荷（各路由自行收窄字段）。 */
export type SocketAck = Record<string, unknown> & {
  key?: unknown;
  adminCapability?: unknown;
};

/** 路由事件监听器（payload 为协议 session，ack 为客户端确认载荷）。 */
export type RouterListener = (payload: SocketSession, ack: SocketAck) => unknown;

/** 路由中间件（连接建立前/事件分发前执行）。 */
export type RouterMiddleware = (event: string, session: SocketSession, data: unknown, next: () => unknown) => unknown;

/** socket.io 服务端 emitter 的最小面（navigation 装配所需）。 */
export interface SocketEmitter {
  id: string;
  emit(event: string, data: unknown): void;
  use(
    handler: (
      ctx: [string, { uuid?: string; data?: unknown }?, ...unknown[]],
      callback: (err?: unknown) => void
    ) => void
  ): void;
  on(event: string | symbol, listener: (payload: SocketSession) => void): void;
}

/* ------------------------------------------------------------------------ *
 * 运行时模块形状别名（供 require(...) 收窄使用；Node 内置类型）。
 * 第三方 SDK 的形状别名见 module-shapes.ts，保持公共契约不依赖 npm 类型。

/** log4js 兼容 Logger 的最小面（`platform/log4js-max-log` 的 default 导出）。 */
export interface LoggerLike {
  info(...args: unknown[]): void;
  warn(...args: unknown[]): void;
  error(...args: unknown[]): void;
  debug?(...args: unknown[]): void;
  getErrorMetrics?(): unknown;
}

export type NodeChildProcessModule = typeof NodeChildProcessTypes;
export type NodeCryptoModule = typeof NodeCryptoTypes;
export type NodeDnsPromisesModule = typeof NodeDnsPromisesTypes;
export type NodeEventsModule = typeof NodeEventsTypes;
export type NodeFsModule = typeof NodeFsTypes;
export type NodeFsPromisesModule = typeof NodeFsPromisesTypes;
export type NodeHttpModule = typeof NodeHttpTypes;
export type NodeHttpsModule = typeof NodeHttpsTypes;
export type NodeNetModule = typeof NodeNetTypes;
export type NodeOsModule = typeof NodeOsTypes;
export type NodePathModule = typeof NodePathTypes;
export type NodeReadlineModule = typeof NodeReadlineTypes;
export type NodeStreamModule = typeof NodeStreamTypes;
export type NodeStreamPromisesModule = typeof NodeStreamPromisesTypes;
export type NodeUtilModule = typeof NodeUtilTypes;

/** 出站 HTTP 端口：领域模块只依赖此最小契约，axios 实现由 platform/http-client 适配器提供。 */
export interface HttpClientStreamResponse {
  status: number;
  headers: Record<string, unknown>;
  data: NodeStreamTypes.Readable;
}

export interface HttpClientPort {
  request(config: Record<string, unknown>): Promise<HttpClientStreamResponse>;
  get(url: string, config?: Record<string, unknown>): Promise<{ data: unknown }>;
}

/** 进程资源采样端口（pidusage 实现由 platform/process-usage 适配器提供）。 */
export interface ProcessUsagePort {
  get(pid: number): Promise<unknown>;
}

/** RCON 客户端端口（rcon-srcds 实现由 platform/rcon-client 适配器提供）。 */
export interface RconClientOptions {
  port: number;
  host: string;
  encoding: string;
  timeout: number;
}

export interface RconClientPort {
  authenticate(password: string): Promise<unknown>;
  isAuthenticated(): boolean;
  execute(command: string): Promise<unknown>;
  disconnect(): Promise<unknown>;
}

export interface RconClientFactoryPort {
  create(options: RconClientOptions): RconClientPort;
}

/** InstanceLike 的窄能力视图：文件管理器只需要身份、配置与工作目录。 */
export type InstanceFileTarget = Pick<InstanceIdentity, "instanceUuid" | "config"> &
  Pick<InstanceRuntime, "absoluteCwdPath">;

/** InstanceLike 的窄能力视图：文件属主解析只需要身份与配置。 */
export type InstanceOwnerTarget = Pick<InstanceIdentity, "instanceUuid" | "config">;

/** InstanceLike 的窄能力视图：容器资源统计只需要配置与运行信息。 */
export type InstanceStatsTarget = Pick<InstanceIdentity, "config" | "info">;

/** InstanceLike 的窄能力视图：镜像拉取命令只需要配置、启动计数、输出和异步任务引用。 */
export type InstanceImagePullTarget = Pick<InstanceIdentity, "config" | "startCount"> &
  Pick<InstanceRuntime, "println" | "asynchronousTask">;

/** InstanceLike 的窄能力视图：调度动作只需要执行预设与查询状态。 */
export type InstanceScheduleTarget = Pick<InstanceRuntime, "execPreset"> & Pick<InstanceIdentity, "status">;

/** InstanceLike 的窄能力视图：启动策略校验只需要配置、身份与工作目录。 */
export type InstanceStartupPolicyTarget = Pick<InstanceIdentity, "config" | "instanceUuid"> &
  Pick<InstanceRuntime, "absoluteCwdPath">;

/** InstanceLike 的窄能力视图：Docker 启动配置与进程适配只需要这些成员。 */
export type InstanceDockerSetupTarget = Pick<InstanceIdentity, "instanceUuid" | "config" | "info"> &
  Pick<InstanceRuntime, "absoluteCwdPath" | "forceExec" | "parseTextParams" | "println"> &
  Pick<InstanceInjectedServices, "dockerProxyService">;

/** InstanceLike 的窄能力视图：Docker 进程输出挂接只需要配置与 print。 */
export type InstanceDockerAttachTarget = Pick<InstanceIdentity, "config"> & Pick<InstanceRuntime, "print">;

/** InstanceLike 的窄能力视图：容器接管启动需要 Docker 启动面加上状态/锁定/错误处理。 */
export type InstanceDockerTakeoverTarget = InstanceDockerSetupTarget &
  Pick<InstanceIdentity, "status"> &
  Pick<InstanceRuntime, "setLock" | "failure" | "releaseResources" | "started">;

/** InstanceLike 的窄能力视图：通用启动命令只需要配置、工作目录、环境与启动输出。 */
export type InstanceStartTarget = Pick<InstanceIdentity, "instanceUuid" | "config"> &
  Pick<InstanceRuntime, "absoluteCwdPath" | "hasCwdPath" | "generateEnv" | "parseTextParams" | "println" | "started">;

/** InstanceLike 的窄能力视图：进程命令只处理进程、配置、换行与失败上报。 */
export type InstanceProcessCommandTarget = Pick<InstanceIdentity, "config"> &
  Pick<InstanceRuntime, "process" | "getCrlfValue" | "failure">;

/** InstanceLike 的窄能力视图：Docker 实例启动需要 Docker 启动面 + 工作目录校验/started。 */
export type InstanceDockerStartTarget = InstanceDockerSetupTarget & Pick<InstanceRuntime, "hasCwdPath" | "started">;

/** InstanceLike 的窄能力视图：到期检查定时器只需要配置、预设执行与输出。 */
export type InstanceExpirationTarget = Pick<InstanceIdentity, "config"> &
  Pick<InstanceRuntime, "execPreset" | "println">;

/** InstanceLike 的窄能力视图：调度分发只需要预设管理、生命周期任务注册与 RCON 工厂。 */
export type InstanceDispatchTarget = Pick<InstanceIdentity, "config"> &
  Pick<InstanceRuntime, "setPreset" | "clearPreset" | "lifeCycleTaskManager"> &
  Pick<InstanceInjectedServices, "rconClientFactory">;

/** InstanceLike 的窄能力视图：重启轮询只需要状态、锁定、输出、预设、隔离身份与失败处理。 */
export type InstanceRestartTarget = Pick<InstanceIdentity, "instanceUuid" | "config" | "status" | "startCount"> &
  Pick<InstanceRuntime, "absoluteCwdPath" | "execPreset" | "failure" | "ignoreEventTaskOnce" | "println" | "setLock">;

/** InstanceLike 的窄能力视图：下载路由只需要配置（到期时间）与工作目录。 */
export type InstanceDownloadTarget = Pick<InstanceIdentity, "config"> & Pick<InstanceRuntime, "absoluteCwdPath">;

/** InstanceLike 的窄能力视图：实例查询路由只需要展示/排序/强制执行所需字段。 */
export type InstanceQueryTarget = Pick<
  InstanceIdentity,
  | "instanceUuid"
  | "config"
  | "info"
  | "instanceStatus"
  | "status"
  | "startCount"
  | "autoRestartCount"
  | "startTimestamp"
> &
  Pick<InstanceRuntime, "process" | "forceExec">;
