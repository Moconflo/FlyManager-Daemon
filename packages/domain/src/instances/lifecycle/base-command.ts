/**
 * 命令执行器基类（instances 模块）。
 */

class BaseCommand {
  info: unknown;

  constructor(info: unknown) {
    this.info = info;
  }

  /**
   * 命令子类按各自的入参签名实现 exec（部分命令需要实例 + 参数/文本）；
   * 基类只保留“任意参数、任意结果”的占位签名，与实际调用方式一致。
   */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 基类占位签名保留任意参数
  async exec(..._args: unknown[]): Promise<unknown> {
    // 基类空实现
    return undefined;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- 基类占位签名保留任意参数
  async stop(..._args: unknown[]): Promise<unknown> {
    // 基类空实现
    return undefined;
  }
}

let __fly_exp_0;
{
  __fly_exp_0 = BaseCommand;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
