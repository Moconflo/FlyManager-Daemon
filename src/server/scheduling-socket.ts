/**
 * 调度任务 socket 路由注册（scheduling 模块）。
 */
import type { RouterListener, SocketAck, SocketSession } from "@flymanager/contracts/types";

/** router-navigation 在本模块用到的注册面。 */
interface NavigationRouter {
  routerApp: {
    on(event: string, listener: RouterListener): void;
  };
}

import type { InstanceTasksInstance } from "../instances/lifecycle/instance-tasks.js";
import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import __fly_dep_0 from "../shared/socket-packet-response.js";
import __fly_dep_1 from "../scheduling/schedule-manager.js";
import __fly_dep_3 from "../shared/type-guards.js";
import __fly_dep_4 from "../shared/app-error.js";
let __fly_exp_0;
{
  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: { instanceTasks?: InstanceTasksInstance; globalConfiguration?: GlobalConfigurationInstance }
  ): void {
    const navigation = { routerApp };
    const asString = __fly_dep_3.asString;
    const socketBase = __fly_dep_0;
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new __fly_dep_4.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/scheduling-socket] globalConfiguration service is required"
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
    const scheduleModule = __fly_dep_1;
    const instanceTasks = services?.instanceTasks;
    if (!instanceTasks)
      throw new __fly_dep_4.AppError(
        "SERVICE_NOT_CONFIGURED",
        "[server/scheduling-socket] instanceTasks service is required"
      );
    const scheduleManager = scheduleModule.createScheduleManager(instanceTasks);
    instanceTasks.registerInstanceCleanupHook((uuid: string) => scheduleManager.deleteInstanceAllTask(uuid));

    navigation.routerApp.on("schedule/register", (payload: SocketSession, ack: SocketAck) => {
      try {
        scheduleManager.registerScheduleJob(ack);
        socket.response(payload, true);
      } catch (err) {
        socket.responseError(payload, err);
      }
    });

    navigation.routerApp.on("schedule/list", (payload: SocketSession, ack: SocketAck) => {
      const instanceUuid = asString(ack.instanceUuid) ?? "";
      socket.response(payload, scheduleManager.listScheduleJob(instanceUuid));
    });

    navigation.routerApp.on("schedule/delete", (payload: SocketSession, ack: SocketAck) => {
      const instanceUuid = asString(ack.instanceUuid) ?? "";
      const name = asString(ack.name) ?? "";
      scheduleManager.deleteScheduleTask(instanceUuid, name);
      socket.response(payload, true);
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
