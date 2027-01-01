/**
 * 实例输出日志缓冲与流事件转发（instances 模块）。
 */

const MAX_BUFFER_CHARS = 1048576;
const MAX_BUFFERED_INSTANCES = 256;
const MAX_TOTAL_BUFFER_CHARS = 8388608;

interface ResponseLike {
  new (uuid: unknown, socket: unknown): unknown;
}

/** 输出日志存储的公开面（`instances/output/output-log-store` 的最小结构）。 */
export interface OutputLogStore {
  append(uuid: string, content: string): Promise<unknown>;
  remove(uuid: string): Promise<unknown>;
}

interface InstanceStatusPayload {
  instanceUuid: string;
  instanceName?: string;
  [key: string]: unknown;
}

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import __fly_dep_0 from "../shared/daemon-protocol-event.js";
import __fly_dep_1 from "../shared/response.js";
import __fly_dep_2 from "../instances/output/output-log-store.js";
import __fly_dep_3 from "../shared/socket-packet-response.js";
import __fly_dep_4 from "../shared/app-error.js";
let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  const utils = __fly_dep_0;
  const ResponseModule = __fly_dep_1;
  const Response = ResponseModule.default as ResponseLike;
  const storeModule = __fly_dep_2;
  let runtimeServices: {
    outputLogStore?: OutputLogStore;
    instanceTasks?: InstanceTasksInstance;
    globalConfiguration?: GlobalConfigurationInstance;
  } | null = null;
  let activeInstanceTasks: InstanceTasksInstance | null = null;
  let subscribedInstanceTasks: InstanceTasksInstance | null = null;

  function subscribeInstanceTasks(instanceTasks: InstanceTasksInstance): void {
    if (subscribedInstanceTasks === instanceTasks) return;
    subscribedInstanceTasks = instanceTasks;
    instanceTasks.on("data", (uuid: string, content: string) => {
      forward(uuid, utils.InstanceStreamEvent.Stdout, { instanceUuid: uuid, text: content });
      outputLogBuffer.append(uuid, content);
    });
    instanceTasks.on("exit", (payload: InstanceStatusPayload) =>
      forwardStatus(utils.InstanceStreamEvent.Stopped, payload)
    );
    instanceTasks.on("open", (payload: InstanceStatusPayload) =>
      forwardStatus(utils.InstanceStreamEvent.Opened, payload)
    );
    instanceTasks.on("failure", (payload: InstanceStatusPayload) =>
      forwardStatus(utils.InstanceStreamEvent.Failure, payload)
    );
    instanceTasks.on("remove", (uuid: string) => {
      outputLogBuffer.discard(uuid);
      // 实例删除时同步清理实例日志存储（原由 instance-tasks 直接调用，改为本模块监听 remove 事件）。
      void getOutputLogStore()
        .remove(uuid)
        .catch(() => undefined);
    });
  }
  __fly_exp_0 = (
    services: {
      outputLogStore?: OutputLogStore;
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
    } = {}
  ): void => {
    runtimeServices = services;
    activeInstanceTasks = services.instanceTasks ?? null;
    if (activeInstanceTasks) subscribeInstanceTasks(activeInstanceTasks);
  };
  let localLogStore: OutputLogStore | null = null;
  function getOutputLogStore(): OutputLogStore {
    const injected = runtimeServices?.outputLogStore;
    if (injected) return injected;
    const globalConfiguration = runtimeServices?.globalConfiguration;
    if (!globalConfiguration)
      throw new __fly_dep_4.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/output-log-buffer] globalConfiguration service is required"
      );
    localLogStore ||= new storeModule.InstanceLogStore(
      storeModule.INSTANCE_OUTPUT_LOG_DIRECTORY,
      undefined,
      globalConfiguration
    );
    return localLogStore;
  }
  const socket = __fly_dep_3;

  const trim = (value: string): string => (value.length > MAX_BUFFER_CHARS ? value.slice(-MAX_BUFFER_CHARS) : value);

  class InstanceOutputLogBuffer {
    pending = new Map<string, string>();
    flushing = new Set<string>();
    pendingChars = 0;

    setPending(uuid: string, content: string): void {
      const previous = this.pending.get(uuid) ?? "";
      this.pendingChars += content.length - previous.length;
      this.pending.delete(uuid);
      if (content) {
        this.pending.set(uuid, content);
      }
      this.trimOverflow();
    }

    trimOverflow(): void {
      while (this.pending.size > MAX_BUFFERED_INSTANCES || this.pendingChars > MAX_TOTAL_BUFFER_CHARS) {
        const key = this.pending.keys().next().value;
        if (key === undefined) {
          break;
        }
        const content = this.pending.get(key) ?? "";
        this.pending.delete(key);
        this.pendingChars = Math.max(0, this.pendingChars - content.length);
      }
    }

    append(uuid: string, content: string): void {
      if (!uuid || !content) {
        return;
      }
      this.setPending(uuid, trim((this.pending.get(uuid) ?? "") + content));
    }

    discard(uuid: string): void {
      const content = this.pending.get(uuid) ?? "";
      this.pending.delete(uuid);
      this.pendingChars = Math.max(0, this.pendingChars - content.length);
    }

    async flush(): Promise<void> {
      await Promise.all([...this.pending.keys()].map((uuid) => this.flushOne(uuid)));
    }

    async flushOne(uuid: string): Promise<void> {
      const content = this.pending.get(uuid) ?? "";
      if (!uuid || !content || this.flushing.has(uuid)) {
        return;
      }
      this.flushing.add(uuid);
      this.setPending(uuid, "");
      try {
        await getOutputLogStore().append(uuid, content);
      } catch {
        this.setPending(uuid, trim(content + (this.pending.get(uuid) ?? "")));
      } finally {
        this.flushing.delete(uuid);
        if (this.pending.get(uuid) === "") {
          this.setPending(uuid, "");
        }
      }
    }
  }

  __fly_exp_1 = MAX_BUFFER_CHARS;
  __fly_exp_2 = MAX_BUFFERED_INSTANCES;
  __fly_exp_3 = MAX_TOTAL_BUFFER_CHARS;
  __fly_exp_4 = InstanceOutputLogBuffer;
  const outputLogBuffer = new InstanceOutputLogBuffer();

  const timer = setInterval(() => {
    void outputLogBuffer.flush();
  }, 500);
  timer.unref?.();

  function forward(uuid: string, event: string, data: unknown): void {
    activeInstanceTasks?.forEachForward(uuid, (socketRef: unknown) => {
      socket.msg(new Response(null, socketRef), event, data);
    });
  }
  function forwardStatus(event: string, payload: InstanceStatusPayload): void {
    forward(payload.instanceUuid, event, {
      instanceUuid: payload.instanceUuid,
      instanceName: payload.instanceName,
    });
  }
}
const __fly_api = {
  configureServices: __fly_exp_0,
  MAX_BUFFER_CHARS: __fly_exp_1,
  MAX_BUFFERED_INSTANCES: __fly_exp_2,
  MAX_TOTAL_BUFFER_CHARS: __fly_exp_3,
  InstanceOutputLogBuffer: __fly_exp_4,
};
export default __fly_api;
