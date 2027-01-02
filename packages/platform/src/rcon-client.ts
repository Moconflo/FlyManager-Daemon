/**
 * RCON 客户端适配器：把 rcon-srcds 归一化为 RconClientFactoryPort。
 */
import rconSrcds from "rcon-srcds";
import type { RconClientFactoryPort, RconClientOptions, RconClientPort } from "@flymanager/contracts/types";

let __fly_exp_0;
{
  const RconClient = rconSrcds as unknown as new (options: RconClientOptions) => RconClientPort;
  __fly_exp_0 = function createRconClientFactory(): RconClientFactoryPort {
    return {
      create(options) {
        return new RconClient(options);
      },
    };
  };
}

const __fly_api = {
  createRconClientFactory: __fly_exp_0,
};
export default __fly_api;
