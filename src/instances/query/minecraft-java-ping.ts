/**
 * Minecraft Java 服务器 Ping 命令（instances 模块）。
 */

/** Ping 命令看到的实例对象。 */
interface PingTarget {
  config: { pingConfig: { ip?: string; port?: number } };
  info: { mcPingOnline: boolean; currentPlayers: number; maxPlayers: number; version: string; latency: number };
  resetPingInfo(): void;
}

import __fly_dep_0 from "../../shared/type-guards.js";
import __fly_dep_1 from "../lifecycle/base-command.js";
import __fly_dep_2 from "../../shared/is-empty-to.js";
import __fly_dep_3 from "./minecraft-legacy-ping.js";
import __fly_dep_4 from "../../security/dns-private-control.js";
let __fly_exp_0;
{
  const asString = __fly_dep_0.asString;

  const errors = __fly_dep_1;
  const utils = __fly_dep_2;
  const streamStatusModule = __fly_dep_3;
  const instance = __fly_dep_4;

  class PingJavaMinecraftServerCommand extends errors.default {
    constructor() {
      super("PingJavaMinecraftServerCommand");
    }

    override async exec(value: PingTarget): Promise<unknown> {
      const ip = value.config.pingConfig.ip || "localhost";
      const port = value.config.pingConfig.port;
      try {
        if (!port) {
          return null;
        }
        const target = await instance.resolveInstanceControlTarget(ip, port);
        const status = await new streamStatusModule.default(target.port, target.address).getStatus();
        if (status.online) {
          value.info.mcPingOnline = true;
          value.info.currentPlayers = utils.toNumber(status.current_players) ?? 0;
          value.info.maxPlayers = utils.toNumber(status.max_players) ?? 0;
          value.info.version = asString(status.version) ?? "";
          value.info.latency = utils.toNumber(status.latency) ?? 0;
        } else {
          value.resetPingInfo();
        }
        return status;
      } catch {
        value.resetPingInfo();
      }
      return null;
    }
  }

  __fly_exp_0 = PingJavaMinecraftServerCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
