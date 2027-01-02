/**
 * 实例状态常量（instance-base、命令、调度与容器接管共享；无实例类依赖）。
 *
 * 独立成模块是为了让生命周期状态成为“叶子依赖”：命令/调度/容器适配器不再需要
 * 反向依赖 instance-base，从而避免形成循环依赖。
 */

const STATUS_BUSY = -1;
const STATUS_STOP = 0;
const STATUS_STOPPING = 1;
const STATUS_STARTING = 2;
const STATUS_RUNNING = 3;
/** 实例类型常量（与 instance-module / instance-base 的静态常量保持一致）。 */
const TYPE_UNIVERSAL = "universal";
const TYPE_MINECRAFT_JAVA = "minecraft/java";
const TYPE_MINECRAFT_BEDROCK = "minecraft/bedrock";

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
let __fly_exp_5;
let __fly_exp_6;
let __fly_exp_7;
let __fly_exp_8;
{
  __fly_exp_0 = STATUS_BUSY;
  __fly_exp_1 = STATUS_STOP;
  __fly_exp_2 = STATUS_STOPPING;
  __fly_exp_3 = STATUS_STARTING;
  __fly_exp_4 = STATUS_RUNNING;
  __fly_exp_5 = TYPE_UNIVERSAL;
  __fly_exp_6 = TYPE_MINECRAFT_JAVA;
  __fly_exp_7 = TYPE_MINECRAFT_BEDROCK;
  __fly_exp_8 = Object.freeze({
    STATUS_BUSY,
    STATUS_STOP,
    STATUS_STOPPING,
    STATUS_STARTING,
    STATUS_RUNNING,
    TYPE_UNIVERSAL,
    TYPE_MINECRAFT_JAVA,
    TYPE_MINECRAFT_BEDROCK,
  });
}
const __fly_api = {
  STATUS_BUSY: __fly_exp_0,
  STATUS_STOP: __fly_exp_1,
  STATUS_STOPPING: __fly_exp_2,
  STATUS_STARTING: __fly_exp_3,
  STATUS_RUNNING: __fly_exp_4,
  TYPE_UNIVERSAL: __fly_exp_5,
  TYPE_MINECRAFT_JAVA: __fly_exp_6,
  TYPE_MINECRAFT_BEDROCK: __fly_exp_7,
  default: __fly_exp_8,
};
export default __fly_api;
