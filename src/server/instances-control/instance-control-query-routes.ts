/**
 * 实例控制路由（查询/只读视图：image_update、select、overview、section、idle_scan、detail）。
 *
 * 从 `server/instances-control/instance-control-routes` 抽出的 6 个查询事件处理器；通过 deps 显式获取
 * 路由依赖，保持原有注册方式、消息与过滤/分页行为不变。
 */
import type {
  InstanceConfig,
  InstanceImageUpdateResult,
  InstanceInfo,
  ProcessUsagePort,
} from "@flymanager/contracts/types";
import type { InstanceQueryTarget } from "@flymanager/contracts/instance-targets";

interface QueryRouteAck {
  instanceUuid: string;
  instanceUuids?: unknown[];
  page?: unknown;
  pageSize?: unknown;
  condition?: unknown;
  [key: string]: unknown;
}

interface QueryRouterAppLike {
  on(event: string, listener: (payload: unknown, ack: QueryRouteAck) => unknown): void;
}

interface QueryMapWrapperLike {
  select(predicate: (item: InstanceQueryTarget) => boolean): InstanceQueryTarget[];
  page(
    items: InstanceQueryTarget[],
    page?: number,
    pageSize?: number
  ): { page: number; pageSize: number; maxPage: number; total?: number; data: InstanceQueryTarget[] };
}

interface QueryInstanceTasks {
  getInstance(instanceUuid: string): InstanceQueryTarget | undefined;
  isGlobalInstance(value: InstanceQueryTarget): boolean;
  getInstances(): InstanceQueryTarget[];
  getQueryMapWrapper(): QueryMapWrapperLike;
}

interface QueryDeps {
  instanceTasks: QueryInstanceTasks;
  socket: {
    msg(payload: unknown, event: string, data: unknown): void;
    error(payload: unknown, event: string, data: unknown): void;
    response(payload: unknown, data: unknown): void;
  };
  errorMessage(value: unknown): string | undefined;
  translate(key: string, options?: Record<string, unknown>): string;
  toNumber(value: unknown): number | null;
  arrayUnique<T>(value: readonly T[]): T[];
  ProcessInfo: new (processUsage: ProcessUsagePort) => { exec(value: unknown): Promise<unknown> };
  processUsage: ProcessUsagePort;
  DefaultDocker: new (options?: object) => { getImage(name: string): { inspect(): Promise<unknown> } };
  inspectInstanceImageUpdate(
    ctx: { config: InstanceConfig; status(): number; process?: InstanceQueryTarget["process"] },
    callback: (image: string) => Promise<unknown>
  ): Promise<InstanceImageUpdateResult>;
  statusRunning: number;
  maxSelectPageSize: number;
}

interface InstanceSummary {
  instanceUuid: string;
  started: number;
  autoRestarted: number;
  status: number;
  config: InstanceConfig;
  info: InstanceInfo;
}

interface IdleScanItem {
  instanceUuid: string;
  nickname: string;
  running: boolean;
  startTimestamp: number;
  idleNetMs: number;
  packageName: string;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../../shared/app-error.js";
let __fly_exp_0;
{
  const asUnknownArray = __fly_dep_0.asUnknownArray;
  const asRecord = __fly_dep_0.asRecord;
  const AppError = __fly_dep_1.AppError;

  function register(routerApp: QueryRouterAppLike, deps: QueryDeps): void {
    function callback(event: unknown, event2: number, event3: number): number {
      const count = Number(event);
      if (!Number.isSafeInteger(count) || count < 1) {
        return event2;
      } else {
        return Math.min(count, event3);
      }
    }
    routerApp.on("instance/image_update", async (payload: unknown, ack: QueryRouteAck) => {
      const instance = deps.instanceTasks.getInstance(ack.instanceUuid);
      if (!instance) {
        throw new AppError("INSTANCE_CONTROL_QUERY_ROUTES_ERROR", "Instance does not exist");
      }
      const inspectInstanceImageUpdate = await (0, deps.inspectInstanceImageUpdate)(
        {
          get config() {
            return instance.config;
          },
          status: () => instance.status(),
          get process() {
            return instance.process;
          },
        },
        (image: string) =>
          new deps.DefaultDocker({
            timeout: 5000,
          })
            .getImage(image)
            .inspect()
      );
      deps.socket.msg(payload, "instance/image_update", inspectInstanceImageUpdate);
    });
    routerApp.on("instance/select", (payload: unknown, ack: QueryRouteAck) => {
      const page = callback((0, deps.toNumber)(ack.page), 1, Number.MAX_SAFE_INTEGER);
      const pageSize = callback((0, deps.toNumber)(ack.pageSize), 1, deps.maxSelectPageSize);
      const condition = asRecord(ack.condition);
      const tag = condition.tag;
      const items: InstanceSummary[] = [];
      const queryMapWrapper = deps.instanceTasks.getQueryMapWrapper();
      const allTags: string[] = [];
      let requiredTags: string[] = [];
      if (tag instanceof Array && tag.length > 0) {
        requiredTags = asUnknownArray(tag).map((item) => String(item).trim());
      }
      const select = queryMapWrapper.select((instance: InstanceQueryTarget) => {
        if (instance.config.tag) {
          allTags.push(...instance.config.tag);
        }
        if (deps.instanceTasks.isGlobalInstance(instance)) {
          return false;
        }
        const instanceName = String(condition.instanceName ?? "").trim();
        const containerName = String(condition.containerName ?? "").trim();
        if (instanceName || containerName) {
          const lowerNickname = String(instance.config.nickname ?? "").toLowerCase();
          const lowerContainer = String(instance.config.docker?.containerName ?? "").toLowerCase();
          const nameMatch = instanceName.length > 0 && lowerNickname.includes(instanceName.toLowerCase());
          const containerMatch = containerName.length > 0 && lowerContainer.includes(containerName.toLowerCase());
          if (!nameMatch && !containerMatch) {
            return false;
          }
        }
        if (condition.status && instance.instanceStatus !== Number(condition.status)) {
          return false;
        }
        if (requiredTags.length > 0) {
          const matchedTags = (instance.config.tag || []).filter((item: string) => requiredTags.includes(item));
          if (matchedTags.length === 0 || matchedTags.length !== requiredTags.length) {
            return false;
          }
        }
        return true;
      });
      select.sort((a: InstanceQueryTarget, b: InstanceQueryTarget) =>
        a.status() !== b.status() ? b.status() - a.status() : a.config.nickname >= b.config.nickname ? 1 : -1
      );
      const result = queryMapWrapper.page(select, page, pageSize);
      result.data.forEach((item: InstanceQueryTarget) => {
        items.push({
          instanceUuid: item.instanceUuid,
          started: item.startCount,
          autoRestarted: item.autoRestartCount,
          status: item.status(),
          config: item.config,
          info: item.info,
        });
      });
      deps.socket.response(payload, {
        page: result.page,
        pageSize: result.pageSize,
        maxPage: result.maxPage,
        total: select.length,
        allTags: (0, deps.arrayUnique)(allTags).slice(0, 60),
        data: items,
      });
    });
    routerApp.on("instance/overview", (payload: unknown) => {
      const items: InstanceSummary[] = [];
      deps.instanceTasks.getInstances().forEach((item: InstanceQueryTarget) => {
        items.push({
          instanceUuid: item.instanceUuid,
          started: item.startCount,
          autoRestarted: item.autoRestartCount,
          status: item.status(),
          config: item.config,
          info: item.info,
        });
      });
      deps.socket.msg(payload, "instance/overview", items);
    });
    routerApp.on("instance/section", (payload: unknown, ack: QueryRouteAck) => {
      const mapped = Array.isArray(ack == null ? undefined : ack.instanceUuids)
        ? (ack.instanceUuids ?? []).map((item: unknown) => String(item))
        : [];
      const set = new Set(mapped);
      const items: InstanceSummary[] = [];
      deps.instanceTasks.getInstances().forEach((item: InstanceQueryTarget) => {
        if (set.has(String(item.instanceUuid))) {
          items.push({
            instanceUuid: item.instanceUuid,
            started: item.startCount,
            autoRestarted: item.autoRestartCount,
            status: item.status(),
            config: item.config,
            info: item.info,
          });
        }
      });
      deps.socket.msg(payload, "instance/section", items);
    });
    routerApp.on("instance/idle_scan", (payload: unknown, ack: QueryRouteAck) => {
      const instanceUuids = ack.instanceUuids || [];
      const set = new Set(instanceUuids.map((item: unknown) => String(item)));
      const items: IdleScanItem[] = [];
      deps.instanceTasks.getInstances().forEach((item: InstanceQueryTarget) => {
        if (set.has(item.instanceUuid) && item.config.processType === "docker") {
          items.push({
            instanceUuid: item.instanceUuid,
            nickname: String(item.config.nickname || item.instanceUuid),
            running: item.status() === deps.statusRunning,
            startTimestamp: Number(item.startTimestamp || 0),
            idleNetMs: Number(item.info?.idleNetMs ?? 0),
            packageName: String(item.config?._packageDNA?.name || ""),
          });
        }
      });
      deps.socket.msg(payload, "instance/idle_scan", items);
    });
    routerApp.on("instance/detail", async (payload: unknown, ack: QueryRouteAck) => {
      try {
        const instanceUuid = ack.instanceUuid;
        const instance = deps.instanceTasks.getInstance(instanceUuid);
        if (!instance) {
          throw new AppError("INSTANCE_CONTROL_QUERY_ROUTES_ERROR", deps.translate("TXT_CODE_3bfb9e04"));
        }
        let processInfo: unknown = null;
        const space = 0;
        try {
          processInfo = await instance.forceExec(new deps.ProcessInfo(deps.processUsage));
        } catch (err) {
          void err;
          /* best-effort: 清理失败不阻断控制路由 */
        }
        deps.socket.msg(payload, "instance/detail", {
          instanceUuid: instance.instanceUuid,
          started: instance.startCount,
          autoRestarted: instance.autoRestartCount,
          status: instance.status(),
          config: instance.config,
          info: instance.info,
          space: space,
          processInfo: processInfo,
        });
      } catch (err2) {
        deps.socket.error(payload, "instance/detail", {
          err: deps.errorMessage(err2),
        });
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
