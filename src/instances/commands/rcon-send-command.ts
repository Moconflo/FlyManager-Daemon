import __fly_ext_0 from "i18next";
/**
 * RCON 发送命令（instances 模块）。
 */
import type { RconClientFactoryPort } from "@flymanager/contracts/types";
import type { InstanceProcessCommandTarget } from "@flymanager/contracts/instance-targets";

/** RCON 命令看到的实例对象：进程命令能力 + 输出；println 放宽消息类型以原样透传错误对象。 */
type RconTarget = InstanceProcessCommandTarget & {
  print(text: unknown): void;
  println(level: string, message: unknown): void;
};

import __fly_dep_1 from "../../shared/app-error.js";
import __fly_dep_2 from "../lifecycle/base-command.js";
import __fly_dep_3 from "./ctrl-is-exit.js";
import __fly_dep_4 from "../../security/dns-private-control.js";

let __fly_exp_0;
{
  const errorMessageModule = __fly_dep_1;
  const AppError = errorMessageModule.AppError;
  const errorMessage = errorMessageModule.errorMessage;
  const i18next = __fly_ext_0 as unknown as { t(key: string): string };
  const errorsModule = __fly_dep_2;
  const BaseCommand = errorsModule.default as new (name: string) => object;
  const instance = __fly_dep_3;
  const instance2 = __fly_dep_4;

  function printRcon(value: RconTarget, text: string): void {
    value.print("[RCON] " + text + "\n");
  }

  class RconSendCommand extends BaseCommand {
    cmd: string;
    rconClientFactory: RconClientFactoryPort | undefined;

    constructor(cmd: string, rconClientFactory?: RconClientFactoryPort) {
      super("RconSendCommand");
      this.cmd = cmd;
      this.rconClientFactory = rconClientFactory;
    }

    async exec(value: RconTarget, text: unknown): Promise<void> {
      if (instance.isExitCommand(value, text)) {
        return;
      }
      try {
        const query = String(text ?? this.cmd);
        if (!query && !this.cmd) {
          return;
        }
        const factory = this.rconClientFactory;
        if (!factory) throw new AppError("RCON_SEND_COMMAND_ERROR", "RCON client factory is not configured");
        const target = await instance2.resolveInstanceControlTarget(
          value.config.rconIp || "localhost",
          value.config.rconPort
        );
        const rcon = factory.create({
          port: target.port,
          host: target.address,
          encoding: "utf8",
          timeout: 6000,
        });
        await rcon.authenticate(value.config.rconPassword);
        if (!rcon.isAuthenticated()) {
          throw new AppError("RCON_SEND_COMMAND_ERROR", i18next.t("TXT_CODE_1b1b2934"));
        }
        await new Promise<void>((resolve, reject) => {
          let settled = false;
          const timer = setTimeout(() => {
            if (!settled) {
              rcon.disconnect().catch(() => {});
              printRcon(value, String(i18next.t("TXT_CODE_386f2d66")));
              resolve();
            }
          }, 10000);
          timer.unref?.();
          rcon
            .execute(query)
            .then((result: unknown) => {
              settled = true;
              printRcon(value, String(result));
              rcon.disconnect().catch(() => {});
              resolve();
            })
            .catch(reject);
          printRcon(value, "<<< " + query);
        });
      } catch (err) {
        value.println("RCON ERROR", errorMessage(err) || err);
      }
    }
  }

  __fly_exp_0 = RconSendCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
