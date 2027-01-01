/**
 * 无 @types 声明的最小第三方模块声明（仅用于原生默认导入；调用点按本地接口断言）。
 * 这些包当前在项目中只通过 `as unknown as X` 的收窄后的本地接口使用。
 */
declare module "dockerode" {
  const Dockerode: unknown;
  export default Dockerode;
}
declare module "@koa/router" {
  const KoaRouter: unknown;
  export default KoaRouter;
}
declare module "stream-throttle" {
  const StreamThrottle: unknown;
  export default StreamThrottle;
}
declare module "pidusage" {
  const pidusage: (pid: number) => Promise<unknown>;
  export default pidusage;
}
declare module "os-utils" {
  const osUtils: unknown;
  export default osUtils;
}
declare module "properties" {
  const properties: unknown;
  export default properties;
}
declare module "node-schedule" {
  const schedule: unknown;
  export default schedule;
}
