import __fly_ext_0 from "events";
import * as __fly_ext_1 from "zod";
/**
 * 路由 EventEmitter 与中间件装配（server 模块）。
 */
import type { RouterMiddleware, SocketAck, SocketEmitter, SocketSession } from "@flymanager/contracts/types";
import type * as NodeEventsType from "node:events";

import __fly_dep_0 from "../platform/i18next-translate.js";
import __fly_dep_2 from "../platform/log4js-max-log.js";
import __fly_dep_3 from "../shared/response.js";
import __fly_dep_4 from "../shared/socket-packet-response.js";
import __fly_dep_5 from "../server/auth-middleware.js";
import __fly_dep_6 from "../server/passport.js";
import __fly_dep_7 from "../server/proxy-service-config.js";
import __fly_dep_8 from "./instances-control/instance-control-routes.js";
import __fly_dep_9 from "../server/output-log-buffer.js";
import __fly_dep_10 from "./files-api/file-events.js";
import __fly_dep_11 from "./files-api/polaris-prepare-publish.js";
import __fly_dep_12 from "../server/stream-routes.js";
import __fly_dep_13 from "../server/docker-module.js";
import __fly_dep_14 from "../server/scheduling-socket.js";
import __fly_dep_15 from "../server/proxies-socket.js";
import __fly_dep_16 from "../shared/app-error.js";

import type MaxActiveMissionsModule from "../security/max-active-missions.js";
import type DownloadTicketMonitorModule from "../files/download/download-ticket-monitor.js";
import type DownloadSessionManagerModule from "../files/download/download-session-manager.js";
import type UploadSessionManagerModule from "../files/upload/upload-session-manager.js";
import type FileLockCoordinatorModule from "../files/manager/new.js";
import type InstanceLogStoreModule from "../instances/output/output-log-store.js";
import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import type { DockerProxyServiceInstance } from "../proxies/docker-proxy-service.js";
import type { UploadManagerInstance } from "../files/upload/upload-manager.js";
import type { PublicDownloadServiceInstance } from "../files/download/max-concurrent-public.js";
import type { ClockPort, ProcessUsagePort, RandomPort } from "@flymanager/contracts/types";

/**
 * 导航运行时装配所需的服务：直接使用各真实实现类的实例类型，
 * 使导出的声明可以命名，避免引用其他模块的私有结构类型。
 */
interface NavigationServices {
  clock?: ClockPort;
  random?: RandomPort;
  instanceTasks?: InstanceTasksInstance;
  globalConfiguration?: GlobalConfigurationInstance;
  proxyService?: DockerProxyServiceInstance;
  uploadManager?: UploadManagerInstance;
  publicDownloadService?: PublicDownloadServiceInstance;
  processUsage?: ProcessUsagePort;
  fileTaskCounter?: { get(): number; increment(): void; decrement(): void };
  ticketMonitor?: InstanceType<typeof DownloadTicketMonitorModule.DownloadTicketMonitor>;
  downloadSessions?: InstanceType<typeof DownloadSessionManagerModule.DownloadSessionManager>;
  uploadSessions?: InstanceType<typeof UploadSessionManagerModule.UploadSessionManager>;
  pathLocks?: InstanceType<typeof FileLockCoordinatorModule.FileLockCoordinator>;
  missionPassport?: InstanceType<typeof MaxActiveMissionsModule.MissionPassport>;
  outputLogStore?: InstanceType<typeof InstanceLogStoreModule.InstanceLogStore>;
}

let __fly_exp_0;
{
  const i18n = __fly_dep_0;
  const events = __fly_ext_0 as unknown as typeof NodeEventsType;

  const logModule = __fly_dep_2;
  const log = logModule.default;
  const responseModule = __fly_dep_3;
  const Response = responseModule.default;
  const socket = __fly_dep_4;
  interface ZodSchemaLike {
    safeParse(input: unknown): { success: boolean };
    nullish(): ZodSchemaLike;
    optional(): ZodSchemaLike;
  }
  interface ZodStringLike extends ZodSchemaLike {
    nullish(): ZodSchemaLike;
    optional(): ZodSchemaLike;
  }
  interface ZodObjectLike extends ZodSchemaLike {
    passthrough(): ZodObjectLike;
  }
  const zod = __fly_ext_1 as unknown as {
    z: {
      string(): ZodStringLike;
      unknown(): ZodSchemaLike;
      object(shape: Record<string, ZodSchemaLike>): ZodObjectLike;
    };
  };
  const socketRequestEnvelopeSchema = zod.z
    .object({
      uuid: zod.z.string().nullish(),
      data: zod.z.unknown(),
    })
    .passthrough();

  class Navigation extends events.EventEmitter {
    middlewares: RouterMiddleware[] = [];
    globalConfiguration: GlobalConfigurationInstance;

    constructor(globalConfiguration: GlobalConfigurationInstance) {
      super();
      this.globalConfiguration = globalConfiguration;
    }

    emitRouter(eventName: string | symbol, session: SocketSession, data: unknown): this {
      try {
        super.emit(eventName, session, data);
      } catch (err) {
        socket.responseError(session, err, undefined, this.globalConfiguration);
      }
      return this;
    }

    override on<P = SocketSession, A = SocketAck>(eventName: string, listener: (payload: P, ack: A) => unknown): this {
      return super.on(eventName, (payload: SocketSession, ack: SocketAck) => {
        try {
          const result = listener(payload as P, ack as A);
          if (result instanceof Promise) {
            result.catch((err: unknown) => {
              try {
                socket.responseError(payload, err, undefined, this.globalConfiguration);
              } catch {
                log.error("[router] uncaught async listener error for " + eventName + ":", err);
              }
            });
          }
        } catch (err) {
          try {
            socket.responseError(payload, err, undefined, this.globalConfiguration);
          } catch {
            log.error("[router] uncaught sync listener error for " + eventName + ":", err);
          }
        }
      });
    }

    use<M extends (...args: never[]) => unknown>(middleware: M): void {
      this.middlewares.push(middleware as unknown as RouterMiddleware);
    }

    getMiddlewares(): RouterMiddleware[] {
      return this.middlewares;
    }
  }

  function createNavigationRuntime(services?: NavigationServices): {
    routerApp: Navigation;
    navigation: (emitter: SocketEmitter) => void;
  } {
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new __fly_dep_16.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/router-navigation] globalConfiguration service is required"
      );
    const routerApp = new Navigation(globalConfiguration);
    const navigation = function navigation(emitter: SocketEmitter): void {
      const options: Record<string, unknown> = {};
      for (const middleware of routerApp.getMiddlewares()) {
        emitter.use((ctx, callback2) => {
          const request = ctx[1];
          if (!request || !socketRequestEnvelopeSchema.safeParse(request).success) {
            log.info("session " + emitter.id + " request data protocol format is incorrect");
            return;
          }
          const session = new Response(request.uuid ?? null, emitter, options);
          try {
            const result = middleware(ctx[0], session, request.data, callback2);
            if (result instanceof Promise) {
              result.catch((err: unknown) => {
                log.error("[router] async middleware error for session " + emitter.id + ":", err);
                try {
                  socket.responseError(session, err, undefined, globalConfiguration);
                } catch {
                  /* best-effort: 可选插件/清理失败不阻断路由注册 */
                }
                try {
                  callback2(err);
                } catch {
                  /* best-effort: 可选插件/清理失败不阻断路由注册 */
                }
              });
            }
          } catch (err) {
            log.error("[router] sync middleware error for session " + emitter.id + ":", err);
            try {
              socket.responseError(session, err, undefined, globalConfiguration);
            } catch {
              /* best-effort: 可选插件/清理失败不阻断路由注册 */
            }
            try {
              callback2(err);
            } catch {
              /* best-effort: 可选插件/清理失败不阻断路由注册 */
            }
          }
        });
      }
      for (const eventName of routerApp.eventNames()) {
        emitter.on(eventName, (payload: SocketSession) => {
          if (!payload || !socketRequestEnvelopeSchema.safeParse(payload).success) {
            log.info("session " + emitter.id + " request data protocol format is incorrect");
            return;
          }
          const session = new Response(payload.uuid ?? null, emitter, options, eventName.toString());
          routerApp.emitRouter(eventName, session, payload.data);
        });
      }
      const session = new Response(null, emitter, options);
      routerApp.emitRouter("connection", session, null);
    };

    const app = routerApp;
    __fly_dep_5.register(app, services);
    __fly_dep_6.register(app, services);
    __fly_dep_7.register(app, services);
    __fly_dep_8.register(app, services);
    __fly_dep_9.configureServices(services);
    __fly_dep_10.register(app, services);
    __fly_dep_11.register(app, services);
    __fly_dep_12.register(app, services);
    __fly_dep_13.register(app, services);
    __fly_dep_14.register(app, services);
    __fly_dep_15.register(app, services);
    log.info(i18n.$t("TXT_CODE_router.initComplete"));
    return { routerApp, navigation };
  }

  __fly_exp_0 = createNavigationRuntime;
}
const __fly_api = {
  createNavigationRuntime: __fly_exp_0,
};
export default __fly_api;
