/** Node fs 端口适配器：业务模块不直接 import node:fs。 */
import fs from "node:fs";

const __fly_api = fs;

export default __fly_api;
