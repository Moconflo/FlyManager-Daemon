import __fly_clock_0 from "@flymanager/runtime-ports/clock";
import type { ClockPort } from "@flymanager/contracts/types";
import type MaxActiveMissionsModule from "../security/max-active-missions.js";

interface StreamSocket {
  id: string;
  disconnect(close?: boolean): void;
  on(event: string, listener: () => void): void;
  [key: string]: unknown;
}

interface StreamLease {
  instanceUuid?: string;
  check?: boolean;
  disconnectCleanupBound?: boolean;
  leaseExpiryTimer?: ReturnType<typeof setTimeout> | undefined;
  [key: string]: unknown;
}

interface StreamSession {
  session?: { type?: string; stream?: StreamLease; [key: string]: unknown };
  socket: StreamSocket;
}

interface StreamAck {
  instanceUuid?: unknown;
  password?: unknown;
  command?: unknown;
  input?: unknown;
  w?: unknown;
  h?: unknown;
  [key: string]: unknown;
}

/** `server/router-navigation` 在本模块用到的注册面。 */
interface NavigationRouter {
  routerApp: {
    use(handler: (ctx: string, session: StreamSession, ack: StreamAck, next: () => Promise<unknown>) => unknown): void;
    on(event: string, handler: (payload: StreamSession, ack: StreamAck) => unknown): void;
  };
}

/** `security/max-active-missions` 真实导出的任务通行证实例类型。 */
type MissionPassport = InstanceType<typeof MaxActiveMissionsModule.MissionPassport>;

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "../platform/pty-path-frpc.js";
import __fly_dep_2 from "../platform/i18next-translate.js";
import __fly_dep_3 from "../security/max-active-missions.js";
import __fly_dep_4 from "../shared/socket-packet-response.js";
import __fly_dep_6 from "../security/max-stream-lease.js";
import __fly_dep_7 from "../proxies/redact-proxy-service.js";
import __fly_dep_8 from "../security/register-stream-access.js";
let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;
  const paths = __fly_dep_1;
  const i18n = __fly_dep_2;
  const instance = __fly_dep_3;
  const socketBase = __fly_dep_4;
  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: {
      missionPassport?: MissionPassport;
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
      clock?: ClockPort;
    }
  ): void {
    const navigation = { routerApp };
    const clock = services?.clock ?? __fly_clock_0;
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/stream-routes] globalConfiguration service is required");
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };

    let localMissionPassport: MissionPassport | null = null;
    function getMissionPassport(): MissionPassport {
      const injected = services?.missionPassport;
      if (injected) return injected;
      localMissionPassport ||= new __fly_dep_3.MissionPassport();
      return localMissionPassport;
    }
    const injectedInstanceTasks = services?.instanceTasks;
    if (!injectedInstanceTasks)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/stream-routes] instanceTasks service is required");
    const instanceTasks: InstanceTasksInstance = injectedInstanceTasks;
    const instance2 = __fly_dep_6;
    const proxy = __fly_dep_7;
    const socket2 = __fly_dep_8;
    const mapped = new Map<string, StreamSession>();
    function callback(payload2222: StreamSession): StreamLease | undefined {
      return payload2222.session?.stream;
    }
    function callback2(payload222: StreamSession, instanceUuid2: string): unknown {
      const streamLeaseInput = callback(payload222);
      return (0, instance2.hasActiveStreamLease)(streamLeaseInput, instanceUuid2);
    }
    function callback3(streamLease2: StreamLease | undefined): void {
      if (streamLease2?.leaseExpiryTimer) {
        clearTimeout(streamLease2.leaseExpiryTimer);
        streamLease2.leaseExpiryTimer = undefined;
      }
    }
    function callback4(payload6: StreamSession, event: number = clock.now()) {
      const streamInstance = callback(payload6);
      const removeExpiredStreamLeases = (0, instance2.removeExpiredStreamLeases)(streamInstance, event);
      for (const item of removeExpiredStreamLeases) {
        instanceTasks.stopForward(item, payload6.socket);
      }
      return removeExpiredStreamLeases;
    }
    function callback5(item22: StreamSession): boolean {
      return (
        item22.session?.type === instance.LOGIN_FROM_STREAM &&
        (0, instance2.getBoundStreamInstances)(callback(item22)).length === 0 &&
        (item22.socket.disconnect(true), true)
      );
    }
    function callback6(item23: StreamSession): void {
      let leaseExpiryTimer: ReturnType<typeof setTimeout> | undefined;
      let unref: (() => void) | undefined;
      if (item23.session?.type !== instance.LOGIN_FROM_STREAM) {
        return;
      }
      const streamLease = callback(item23);
      if (!streamLease) {
        return;
      }
      callback3(streamLease);
      const getNextStreamLeaseExpiresAt = (0, instance2.getNextStreamLeaseExpiresAt)(streamLease);
      if (getNextStreamLeaseExpiresAt === undefined) {
        callback5(item23);
        return;
      }
      const max = Math.max(0, getNextStreamLeaseExpiresAt - clock.now());
      streamLease.leaseExpiryTimer = setTimeout(() => {
        streamLease.leaseExpiryTimer = undefined;
        callback4(item23);
        if (!callback5(item23)) {
          callback6(item23);
        }
      }, max);
      if ((unref = (leaseExpiryTimer = streamLease.leaseExpiryTimer).unref) !== null && unref !== undefined) {
        unref.call(leaseExpiryTimer);
      }
    }
    function callback7(payload22: StreamSession, ack22: StreamAck): string {
      const instanceUuid = ack22 == null ? undefined : ack22.instanceUuid;
      if (instanceUuid) {
        if (typeof instanceUuid !== "string" || !callback2(payload22, instanceUuid)) {
          throw new AppError("STREAM_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        return instanceUuid;
      }
      const streamSession = callback(payload22);
      if (streamSession?.instanceUuid) {
        return streamSession.instanceUuid;
      }
      throw new AppError("STREAM_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
    }
    (0, socket2.registerStreamAccessGrantRevoker)(function (value15: unknown) {
      const trimmed = String(value15 || "").trim();
      if (!trimmed) {
        throw new AppError("STREAM_ROUTES_ERROR", "Stream access grant identity is incomplete");
      }
      let activeSessions = 0;
      let activeBindings = 0;
      for (const item2 of Array.from(mapped.values())) {
        const boundInstance = callback(item2);
        const item3 = (0, instance2.getBoundStreamInstances)(boundInstance).filter(
          (item4) => (0, instance2.getStreamAccessGrantUuid)(boundInstance, item4) === trimmed
        );
        if (item3.length !== 0 && boundInstance) {
          activeSessions++;
          activeBindings += item3.length;
          for (const item5 of item3) {
            instanceTasks.stopForward(item5, item2.socket);
            (0, instance2.unbindStreamLease)(boundInstance, item5);
          }
          if (!callback5(item2)) {
            callback6(item2);
          }
        }
      }
      return {
        activeSessions: activeSessions,
        activeBindings: activeBindings,
      };
    });
    navigation.routerApp.use(
      async (ctx: string, next2: StreamSession, value18: StreamAck, next: () => Promise<unknown>) => {
        if (ctx === "stream/auth") {
          return next();
        } else if (ctx.startsWith("stream")) {
          if (next2.session?.type === instance.LOGIN_BY_TOP_LEVEL) {
            return await next();
          } else {
            callback4(next2);
            if (
              next2.session?.stream &&
              next2.session.stream.check === true &&
              next2.session?.type === instance.LOGIN_FROM_STREAM &&
              callback2(
                next2,
                String((value18 == null ? undefined : value18.instanceUuid) || next2.session.stream.instanceUuid || "")
              )
            ) {
              return await next();
            } else {
              callback5(next2);
              return socket.error(next2, "error", paths.IGNORE, {
                disablePrint: true,
              });
            }
          }
        } else {
          return await next();
        }
      }
    );
    navigation.routerApp.on("stream/auth", (payload: StreamSession, ack: StreamAck) => {
      try {
        const password = ack.password;
        const takeMission =
          typeof password === "string" ? getMissionPassport().takeMission(password, "stream_channel") : null;
        if (!takeMission) {
          throw new AppError("STREAM_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_stream_router.taskNotExist"));
        }
        const parameter = takeMission.parameter;
        if (!parameter) {
          throw new AppError("STREAM_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_stream_router.taskNotExist"));
        }
        const missionInstanceUuid = typeof parameter.instanceUuid === "string" ? parameter.instanceUuid : "";
        const flag = instanceTasks.getInstance(missionInstanceUuid);
        if (!flag) {
          throw new AppError("STREAM_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_stream_router.instanceNotExist"));
        }
        const rawAccessGrantUuid = parameter.accessGrantUuid;
        const accessGrantUuid = rawAccessGrantUuid ? String(rawAccessGrantUuid) : undefined;
        callback4(payload);
        const connectedInstance = callback2(payload, flag.instanceUuid);
        if (payload.session?.type) {
          (0, instance.bindStreamInstance)(payload, flag.instanceUuid, parameter.leaseExpiresAt, accessGrantUuid, () =>
            clock.now()
          );
        } else {
          (0, instance.streamLoginSuccessful)(
            payload,
            flag.instanceUuid,
            parameter.leaseExpiresAt,
            accessGrantUuid,
            () => clock.now()
          );
        }
        if (!connectedInstance) {
          instanceTasks.forward(flag.instanceUuid, payload.socket);
        }
        (function (value22) {
          const streamConnection = callback(value22);
          if (streamConnection && !streamConnection.disconnectCleanupBound) {
            streamConnection.disconnectCleanupBound = true;
            mapped.set(value22.socket.id, value22);
            value22.socket.on("disconnect", () => {
              mapped.delete(value22.socket.id);
              callback3(streamConnection);
              for (const item6 of (0, instance2.getBoundStreamInstances)(streamConnection)) {
                instanceTasks.stopForward(item6, value22.socket);
              }
            });
          }
        })(payload);
        callback6(payload);
        socket.response(payload, true);
      } catch (err) {
        socket.responseError(payload, err, {
          disablePrint: true,
        });
      }
    });
    navigation.routerApp.on("stream/detail", async (payload2: StreamSession, ack2: StreamAck) => {
      try {
        const taskInstanceUuid = callback7(payload2, ack2);
        const flag2 = instanceTasks.getInstance(taskInstanceUuid);
        if (!flag2) {
          throw new AppError("STREAM_ROUTES_ERROR", (0, i18n.$t)("TXT_CODE_3bfb9e04"));
        }
        socket.response(payload2, {
          instanceUuid: flag2.instanceUuid,
          started: flag2.startCount,
          autoRestarted: flag2.autoRestartCount,
          status: flag2.status(),
          config: (0, proxy.redactInstanceConfigSecrets)(flag2.config),
          info: flag2.info,
          watcher: flag2.watchers.size,
        });
      } catch (err2) {
        socket.responseError(payload2, err2);
      }
    });
    navigation.routerApp.on("stream/input", async (payload3: StreamSession, ack3: StreamAck) => {
      try {
        const command = ack3.command;
        const taskInstanceUuid2 = callback7(payload3, ack3);
        const value25 = instanceTasks.getInstance(taskInstanceUuid2);
        await (value25 == null ? undefined : value25.execPreset("command", command));
      } catch (err3) {
        /* best-effort: socket 清理失败不阻断响应 */
      }
    });
    navigation.routerApp.on("stream/write", async (payload4: StreamSession, ack4: StreamAck) => {
      try {
        const input = ack4.input;
        const taskInstanceUuid3 = callback7(payload4, ack4);
        const value27 = instanceTasks.getInstance(taskInstanceUuid3);
        if (value27 == null ? undefined : value27.process) {
          if (typeof input === "string" || Buffer.isBuffer(input)) {
            value27!.process!.write(input);
          }
        }
      } catch (err4) {
        /* best-effort: socket 清理失败不阻断响应 */
      }
    });
    navigation.routerApp.on("stream/resize", async (payload5: StreamSession, ack5: StreamAck) => {
      try {
        const taskInstanceUuid4 = callback7(payload5, ack5);
        const flag3 = instanceTasks.getInstance(taskInstanceUuid4);
        if (flag3 && (flag3.watchers.has(payload5.socket.id) || flag3.watchers.size < 256)) {
          flag3.watchers.set(payload5.socket.id, {
            terminalSize: {
              w: Number(ack5.w) || 0,
              h: Number(ack5.h) || 0,
            },
          });
        }
        if (flag3) {
          await flag3.execPreset("resize");
        }
      } catch (err5) {
        /* best-effort: socket 清理失败不阻断响应 */
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
