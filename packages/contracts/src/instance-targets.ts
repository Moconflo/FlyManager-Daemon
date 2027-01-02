/**
 * InstanceLike 窄能力视图：把各消费者真正需要的实例成员显式收窄，避免它们依赖完整实例面。
 */
import type {
  InstanceAsyncTaskStopTarget,
  InstanceIdentity,
  InstanceInjectedServices,
  InstanceRuntime,
} from "./types.js";

/** InstanceLike 的窄能力视图：文件管理器只需要身份、配置与工作目录。 */
export type InstanceFileTarget = Pick<InstanceIdentity, "instanceUuid" | "config"> &
  Pick<InstanceRuntime, "absoluteCwdPath">;

/** InstanceLike 的窄能力视图：文件属主解析只需要身份与配置。 */
export type InstanceOwnerTarget = Pick<InstanceIdentity, "instanceUuid" | "config">;

/** InstanceLike 的窄能力视图：容器资源统计只需要配置与运行信息。 */
export type InstanceStatsTarget = Pick<InstanceIdentity, "config" | "info">;

/** 强制结束实例（kill）所需的最小实例面。 */
export type InstanceKillTarget = InstanceAsyncTaskStopTarget &
  Pick<InstanceIdentity, "config" | "startTimestamp"> &
  Pick<InstanceRuntime, "process" | "ignoreEventTaskOnce">;

/** PTY 启动所需的最小实例面。 */
export type InstancePtyTarget = Pick<InstanceIdentity, "instanceUuid" | "config"> &
  Pick<
    InstanceRuntime,
    | "absoluteCwdPath"
    | "hasCwdPath"
    | "generateEnv"
    | "parseTextParams"
    | "println"
    | "started"
    | "failure"
    | "forceExecDefault"
    | "execPreset"
  >;

/** 启动命令基类所需的最小实例面：覆盖普通启动、PTY 与 Docker 接管子类的入参契约。 */
export type InstanceStartCommandTarget = InstancePtyTarget &
  InstanceDockerTakeoverTarget &
  InstanceStartTarget &
  Pick<InstanceIdentity, "startCount" | "startTimestamp">;

/** 实例更新动作所需的最小实例面：Docker 接手、运行环境与输出。 */
export type InstanceUpdateTarget = InstanceDockerSetupTarget & Pick<InstanceRuntime, "print" | "generateEnv">;

/** 通用更新命令（exec/stop）所需的最小实例面。 */
export type InstanceGeneralUpdateTarget = InstanceUpdateTarget &
  Pick<InstanceIdentity, "status"> &
  Pick<InstanceRuntime, "failure" | "setLock" | "asynchronousTask">;

/** QuickInstallTask 所需的最小实例面（同时满足更新动作与安装流程）。 */
export type InstanceQuickInstallTarget = InstanceUpdateTarget &
  Pick<InstanceIdentity, "status"> &
  Pick<InstanceRuntime, "asynchronousTask" | "parameters" | "resetConfigWithoutDocker" | "failure"> &
  Pick<InstanceInjectedServices, "clock" | "httpClient">;

/** 安装命令所需的最小实例面：QuickInstall 面 + 工作目录/锁。 */
export type InstanceInstallTarget = InstanceQuickInstallTarget & Pick<InstanceRuntime, "setLock" | "hasCwdPath">;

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
