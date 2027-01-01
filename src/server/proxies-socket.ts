/**
 * 代理服务 socket 路由（proxies 模块）。
 */
import type { InstanceConfig, SocketAck, SocketSession } from "@flymanager/contracts/types";

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import type { DockerProxyServiceInstance } from "../proxies/docker-proxy-service.js";
import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_1 from "../shared/daemon-protocol-event.js";
import __fly_dep_2 from "../shared/socket-packet-response.js";
import __fly_dep_3 from "../proxies/docker-proxy-service.js";
import __fly_dep_4 from "../platform/http-client.js";
let __fly_exp_0;
{
  const errorMessageModule = __fly_dep_0;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  const utils = __fly_dep_1;
  const socketBase = __fly_dep_2;
  function register(
    routerApp: {
      on(event: string, handler: (payload: SocketSession, ack: SocketAck) => unknown): void;
    },
    services?: {
      instanceTasks?: InstanceTasksInstance;
      globalConfiguration?: GlobalConfigurationInstance;
      proxyService?: DockerProxyServiceInstance;
    }
  ): void {
    const navigation = { routerApp };
    const proxyModule = __fly_dep_3;
    const instanceTasks = services?.instanceTasks;
    if (!instanceTasks)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/proxies-socket] instanceTasks service is required");
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/proxies-socket] globalConfiguration service is required");
    const proxyService =
      services?.proxyService ?? new proxyModule.DockerProxyService(globalConfiguration, __fly_dep_4.createHttpClient());
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };

    interface ProxyAssignAck extends SocketAck {
      customProxy?: InstanceConfig["proxy"]["customProxy"];
      noProxy?: InstanceConfig["proxy"]["noProxy"];
    }
    navigation.routerApp.on(utils.DaemonProtocolEvent.ProxyStatus, (payload: SocketSession) => {
      socket.msg(payload, utils.DaemonProtocolEvent.ProxyStatus, proxyService.getStatus());
    });
    navigation.routerApp.on(utils.DaemonProtocolEvent.ProxyRefresh, async (payload: SocketSession, ack: SocketAck) => {
      try {
        const mode = ack?.mode;
        if (mode === "pool") {
          await proxyService.ensurePool(true);
        } else if (mode === "tunnel") {
          await proxyService.fetchProxies("tunnel", 1);
        } else {
          await proxyService.ensurePool(true);
        }
        socket.msg(payload, utils.DaemonProtocolEvent.ProxyRefresh, { status: proxyService.getStatus() });
      } catch (err: unknown) {
        socket.error(payload, utils.DaemonProtocolEvent.ProxyRefresh, {
          message: errorMessage(err) || String(err),
        });
      }
    });
    navigation.routerApp.on(utils.DaemonProtocolEvent.ProxyRelease, async (payload: SocketSession, ack: SocketAck) => {
      try {
        if (ack?.all) {
          await proxyService.releaseAll();
        } else if (Array.isArray(ack?.ips)) {
          await proxyService.releaseByIps(ack.ips.map((item: unknown) => String(item)));
        }
        socket.msg(payload, utils.DaemonProtocolEvent.ProxyRelease, { status: proxyService.getStatus() });
      } catch (err: unknown) {
        socket.error(payload, utils.DaemonProtocolEvent.ProxyRelease, {
          message: errorMessage(err) || String(err),
        });
      }
    });
    navigation.routerApp.on(
      utils.DaemonProtocolEvent.ProxyAssign,
      async (payload: SocketSession, ack: ProxyAssignAck) => {
        try {
          const instances = Array.isArray(ack?.instances) ? ack.instances.map((item: unknown) => String(item)) : [];
          const policy = String(ack?.policy || "inherit");
          if (!["inherit", "enabled", "disabled"].includes(policy)) {
            throw new AppError("SOCKET_ERROR", "Invalid policy");
          }
          const updated: string[] = [];
          for (const uuid of instances) {
            const instance = instanceTasks.getInstance(uuid);
            if (instance && instance.config.processType === "docker") {
              instance.parameters(
                {
                  proxy: {
                    policy,
                    customProxy: ack?.customProxy,
                    noProxy: ack?.noProxy,
                  },
                },
                true
              );
              updated.push(uuid);
            }
          }
          socket.msg(payload, utils.DaemonProtocolEvent.ProxyAssign, { updated });
        } catch (err: unknown) {
          socket.error(payload, utils.DaemonProtocolEvent.ProxyAssign, {
            message: errorMessage(err) || String(err),
          });
        }
      }
    );
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
