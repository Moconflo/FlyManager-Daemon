/** Node crypto 端口适配器：哈希/随机字节/安全比较统一经此模块，业务模块不直接 import crypto。 */
import nodeCrypto from "node:crypto";

const __fly_api = nodeCrypto;

export default __fly_api;
