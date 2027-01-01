/**
 * 进程 IO 端口适配器：所有子进程启动/执行统一经过此模块，业务模块不直接 import child_process。
 * 适配器保留 Node child_process 的调用面；测试可在模块边界替换实现。
 */
import childProcess from "node:child_process";

const __fly_api = childProcess;

export default __fly_api;
