/**
 * 穷尽检查助手：供可辨识联合/字面量联合的 switch 默认分支使用。
 * 运行期用于捕获未覆盖的新分支；类型层要求传入参数已收窄为 never。
 */
function assertNever(value: never): never {
  throw new Error("Unexpected variant: " + String(value));
}

const __fly_api = {
  assertNever,
};

export default __fly_api;
