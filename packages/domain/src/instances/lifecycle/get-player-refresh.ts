/**
 * 玩家列表定时刷新（instances 模块）。
 */

function getPlayerRefreshIntervalMs(): number {
  return 60000;
}

let __fly_exp_0;
let __fly_exp_1;
{
  __fly_exp_0 = getPlayerRefreshIntervalMs;

  class TimeCheck {
    status = 0;
    name = "TimeCheck";
    refreshing = false;
    generation = 0;
    task: ReturnType<typeof setInterval> | undefined;

    async start(value: { execPreset(action: string): Promise<unknown> }): Promise<void> {
      if (this.task) {
        clearInterval(this.task);
      }
      const generation = ++this.generation;
      const handler = async (): Promise<void> => {
        if (!this.refreshing && generation === this.generation) {
          this.refreshing = true;
          try {
            await value.execPreset("refreshPlayers");
          } catch {
            // best-effort: 忽略刷新错误
          } finally {
            this.refreshing = false;
          }
        }
      };
      this.task = setInterval(() => {
        void handler();
      }, 60000);
      this.task.unref?.();
    }

    async stop(value: { resetPingInfo(): void }): Promise<void> {
      this.generation += 1;
      value.resetPingInfo();
      if (this.task) {
        clearInterval(this.task);
      }
      this.task = undefined;
    }
  }

  __fly_exp_1 = TimeCheck;
}
const __fly_api = {
  getPlayerRefreshIntervalMs: __fly_exp_0,
  default: __fly_exp_1,
};
export default __fly_api;
