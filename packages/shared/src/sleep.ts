/**
 * sleep（shared 模块）。
 */

function sleep(value: number): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, value);
  });
}

let __fly_exp_0;
{
  __fly_exp_0 = sleep;
}
const __fly_api = {
  sleep: __fly_exp_0,
};
export default __fly_api;
