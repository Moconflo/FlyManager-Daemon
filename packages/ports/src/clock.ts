import type { ClockPort } from "@flymanager/contracts/types";
/**
 * 系统时钟端口适配器：业务模块通过它读取当前时间，避免直接耦合 Date.now()。
 * 适配器实现 ClockPort；测试可用假时钟替换该模块。
 */
const __fly_api: ClockPort = {
  now(): number {
    return Date.now();
  },
};

export default __fly_api;
