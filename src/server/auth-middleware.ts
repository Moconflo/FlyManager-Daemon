import __fly_ext_0 from "@flymanager/runtime-ports/crypto";
/**
 * daemon socket 鉴权中间件与 auth 路由（security 模块）。
 */
import type { SocketAck, SocketSession } from "@flymanager/contracts/types";

type AuthMiddleware = (event: string, session: SocketSession, data: unknown, next: () => Promise<void>) => unknown;

interface NavigationRouter {
  routerApp: {
    use(middleware: AuthMiddleware): void;
    on(event: string, listener: (payload: SocketSession, ack: SocketAck) => unknown): void;
  };
}

import type { GlobalConfigurationInstance } from "../platform/global-config.js";

import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_2 from "../platform/pty-path-frpc.js";
import __fly_dep_4 from "../platform/i18next-translate.js";
import __fly_dep_5 from "../platform/log4js-max-log.js";
import __fly_dep_6 from "../security/daemon-admin-capability.js";
import __fly_dep_7 from "../shared/uuid-global-is.js";
import __fly_dep_8 from "../security/max-active-missions.js";
import __fly_dep_9 from "../shared/socket-packet-response.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  const crypto = __fly_ext_0;
  const paths = __fly_dep_2;
  const i18n = __fly_dep_4;
  const logModule = __fly_dep_5;
  const log = logModule;
  const security = __fly_dep_6;
  const instance = __fly_dep_7;
  const instance2 = __fly_dep_8;
  const socketBase = __fly_dep_9;
  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: { globalConfiguration?: GlobalConfigurationInstance }
  ): void {
    const navigation = { routerApp };
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/auth-middleware] globalConfiguration service is required");
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };
    navigation.routerApp.use(
      async (event: string, session: SocketSession, data: unknown, next: () => Promise<void>) => {
        const rawSocket = session.socket;
        if (event.startsWith("stream")) {
          return next();
        }
        if (event === "auth") {
          return await next();
        }
        if (!session.session) {
          throw new AppError("AUTH_MIDDLEWARE_ERROR", "Session does not exist in authentication middleware.");
        }
        const authenticated =
          session.session.key === globalConfiguration.config.key &&
          session.session.type === instance2.LOGIN_BY_TOP_LEVEL &&
          session.session.login &&
          session.session.id;
        if (!authenticated) {
          log.default.warn(
            i18n.$t("TXT_CODE_auth_router.notAccess", {
              id: rawSocket.id,
              address: rawSocket.handshake?.address,
              event,
            })
          );
          return socket.error(session, "error", paths.IGNORE, { disablePrint: true });
        }
        if (instance.requestTargetsGlobalInstance(data)) {
          log.default.warn("Blocked remote access to the global instance: " + event + " (" + rawSocket.id + ")");
          return socket.error(session, "error", paths.IGNORE, { disablePrint: true });
        }
        return await next();
      }
    );

    navigation.routerApp.on("auth", (payload: SocketSession, ack: SocketAck) => {
      try {
        let address = payload.socket.handshake?.address ?? "";
        if (address.startsWith("::ffff:")) {
          address = address.substring(7);
        }
        const configKey = globalConfiguration.config;
        const blocked = configKey.whiteListPanelIp && !configKey.whiteListPanelIps.includes(address);
        // ack.key 来自未受信任的客户端载荷：只有字符串才作为凭据参与校验。
        const providedKey = typeof ack?.key === "string" ? ack.key : "";
        const verifyKey = (() => {
          if (!ack || typeof ack !== "object" || Array.isArray(ack)) {
            return false;
          }
          const expected = String(configKey.key ?? "");
          if (!expected || !providedKey) {
            return false;
          }
          const expectedBuffer = Buffer.from(expected, "utf8");
          const actualBuffer = Buffer.from(providedKey, "utf8");
          return expectedBuffer.length === actualBuffer.length && crypto.timingSafeEqual(actualBuffer, expectedBuffer);
        })();
        const verifyCapability = security.verifyAdminCapability(ack?.adminCapability, configKey.adminKey);
        if (blocked || !verifyKey || !verifyCapability) {
          socket.msg(payload, "auth", false);
        } else {
          log.default.info(
            i18n.$t("TXT_CODE_auth_router.access", {
              id: payload.socket.id,
              address: payload.socket.handshake?.address,
            })
          );
          instance2.loginSuccessful(payload, providedKey);
          socket.msg(payload, "auth", true);
        }
      } catch {
        socket.msg(payload, "auth", false);
      }
    });

    navigation.routerApp.on("connection", (payload: SocketSession) => {
      const session = payload.session;
      setTimeout(() => {
        if (!session?.login) {
          payload.socket.disconnect?.();
          log.default.info(
            i18n.$t("TXT_CODE_auth_router.disconnect", {
              id: payload.socket.id,
              address: payload.socket.handshake?.address,
            })
          );
        }
      }, 6000);
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
