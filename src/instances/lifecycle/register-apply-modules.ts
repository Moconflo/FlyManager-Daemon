/**
 * 实例类型模块注册/应用（instances 模块）。
 */

interface InstanceTypeModule {
  match(value: unknown): boolean;
  apply(value: unknown): void;
}

let __fly_exp_0;
let __fly_exp_1;
{
  const modules: InstanceTypeModule[] = [];

  __fly_exp_0 = function registerInstanceTypeModule(value: InstanceTypeModule): void {
    modules.push(value);
  };

  __fly_exp_1 = function applyInstanceTypeModules(value: unknown): void {
    for (const item of modules) {
      if (item.match(value)) {
        item.apply(value);
      }
    }
  };
}
const __fly_api = {
  registerInstanceTypeModule: __fly_exp_0,
  applyInstanceTypeModules: __fly_exp_1,
};
export default __fly_api;
