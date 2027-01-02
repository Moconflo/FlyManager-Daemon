/** Node net 端口适配器：业务模块不直接 import node:net。 */
import net from "node:net";

const __fly_api = net;

export default __fly_api;
