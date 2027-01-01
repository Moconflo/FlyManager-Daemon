/**
 * 随机标识端口适配器：UUID/会话标识生成集中在此，业务模块不直接依赖 uuid。
 * 适配器实现 RandomPort；测试可按模块替换。
 */
import * as uuid from "uuid";
import type { RandomPort } from "@flymanager/contracts/types";

const __fly_api: RandomPort = {
  uuid(): string {
    return uuid.v4();
  },
};

export default __fly_api;
