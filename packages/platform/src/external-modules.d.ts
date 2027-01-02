/** 无 @types 声明的第三方模块最小声明（platform 包内使用）。 */
declare module "dockerode" {
  const Dockerode: unknown;
  export default Dockerode;
}
declare module "pidusage" {
  const pidusage: (pid: number) => Promise<unknown>;
  export default pidusage;
}
declare module "os-utils" {
  const osUtils: unknown;
  export default osUtils;
}
