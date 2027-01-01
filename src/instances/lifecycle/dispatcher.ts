/**
 * 实例功能分发器（FunctionDispatcher）（instances 模块）。
 */
import type { InstanceDispatchTarget } from "@flymanager/contracts/instance-targets";

import __fly_dep_0 from "../../containers/cpu-max-stats.js";
import __fly_dep_1 from "../commands/ctrl-is-exit.js";
import __fly_dep_2 from "../commands/general-update-command.js";
import __fly_dep_3 from "../commands/install-command.js";
import __fly_dep_4 from "../commands/kill-command.js";
import __fly_dep_5 from "../commands/null-command.js";
import __fly_dep_6 from "../commands/rcon-send-command.js";
import __fly_dep_7 from "../commands/restart-poll-interval.js";
import __fly_dep_8 from "../commands/start-command.js";
import __fly_dep_9 from "../commands/stop-command.js";
import __fly_dep_10 from "./get-player-refresh.js";
import __fly_dep_11 from "./instance-module-alt.js";
import __fly_dep_12 from "./instance-module-altb.js";
import __fly_dep_13 from "../pty/pty-process-adapter.js";
import __fly_dep_14 from "../pty/tty-resize.js";
import __fly_dep_15 from "../pty/tty-resize-container.js";
import __fly_dep_16 from "../query/minecraft-java-ping.js";
import __fly_dep_17 from "./base-command.js";
import __fly_dep_18 from "./instance-module.js";
import __fly_dep_19 from "./register-apply-modules.js";
let __fly_exp_0;
{
  type ModuleCtor = new (...args: unknown[]) => unknown;
  const __dispatch_0 = __fly_dep_0;
  const __dispatch_1 = __fly_dep_1;
  const __dispatch_2 = __fly_dep_2;
  const __dispatch_3 = __fly_dep_3;
  const __dispatch_4 = __fly_dep_4;
  const __dispatch_5 = __fly_dep_5;
  const __dispatch_6 = __fly_dep_6;
  const __dispatch_7 = __fly_dep_7;
  const __dispatch_8 = __fly_dep_8;
  const __dispatch_9 = __fly_dep_9;
  const __dispatch_10 = __fly_dep_10;
  const __dispatch_11 = __fly_dep_11;
  const __dispatch_12 = __fly_dep_12;
  const __dispatch_13 = __fly_dep_13;
  const __dispatch_14 = __fly_dep_14;
  const __dispatch_15 = __fly_dep_15;
  const __dispatch_16 = __fly_dep_16;
  function toCtor(mod: unknown): ModuleCtor {
    const ctor = (mod as { default?: ModuleCtor }).default;
    if (!ctor) throw new Error("dispatcher module missing default export");
    return ctor;
  }
  const dispatcherModules: Record<string, ModuleCtor> = {
    "containers/cpu-max-stats": toCtor(__dispatch_0),
    "instances/commands/ctrl-is-exit": toCtor(__dispatch_1),
    "instances/commands/general-update-command": toCtor(__dispatch_2),
    "instances/commands/install-command": toCtor(__dispatch_3),
    "instances/commands/kill-command": toCtor(__dispatch_4),
    "instances/commands/null-command": toCtor(__dispatch_5),
    "instances/commands/rcon-send-command": toCtor(__dispatch_6),
    "instances/commands/restart-poll-interval": toCtor(__dispatch_7),
    "instances/commands/start-command": toCtor(__dispatch_8),
    "instances/commands/stop-command": toCtor(__dispatch_9),
    "instances/lifecycle/get-player-refresh": toCtor(__dispatch_10),
    "instances/lifecycle/instance-module-alt": toCtor(__dispatch_11),
    "instances/lifecycle/instance-module-altb": toCtor(__dispatch_12),
    "instances/pty/pty-process-adapter": toCtor(__dispatch_13),
    "instances/pty/tty-resize": toCtor(__dispatch_14),
    "instances/pty/tty-resize-container": toCtor(__dispatch_15),
    "instances/query/minecraft-java-ping": toCtor(__dispatch_16),
  };
  function d(id: string): ModuleCtor {
    const ctor = dispatcherModules[id];
    if (!ctor) throw new Error("unknown dispatcher module: " + id);
    return ctor;
  }
  const BaseCommand = __fly_dep_17.default;
  const instanceConfigModule = __fly_dep_18;
  const instance8 = __fly_dep_19;

  class FunctionDispatcher extends BaseCommand {
    constructor() {
      super("FunctionDispatcher");
    }

    override async exec(value: InstanceDispatchTarget): Promise<void> {
      value.lifeCycleTaskManager.clearLifeCycleTask();
      value.clearPreset();
      value.lifeCycleTaskManager.registerLifeCycleTask(new (d("instances/lifecycle/instance-module-alt"))());
      const presets: Array<[string, unknown]> = [
        ["command", new (d("instances/commands/ctrl-is-exit"))()],
        ["stop", new (d("instances/commands/stop-command"))()],
        ["kill", new (d("instances/commands/kill-command"))()],
        ["restart", new (d("instances/commands/restart-poll-interval"))()],
        ["update", new (d("instances/commands/general-update-command"))()],
        ["refreshPlayers", new (d("instances/commands/null-command"))()],
        ["install", new (d("instances/commands/install-command"))()],
      ];
      presets.forEach(([name, command]) => value.setPreset(name, command));
      const processType = value.config.processType;
      const isGeneral = !processType || processType === "general";
      if (isGeneral) {
        value.setPreset("start", new (d("instances/commands/start-command"))());
      }
      if (isGeneral && value.config.terminalOption.pty) {
        value.setPreset("start", new (d("instances/pty/pty-process-adapter"))());
        value.setPreset("resize", new (d("instances/pty/tty-resize"))());
      }
      if (processType === "docker") {
        value.setPreset("start", new (d("instances/lifecycle/instance-module-altb"))());
        value.setPreset("resize", new (d("instances/pty/tty-resize-container"))());
        value.lifeCycleTaskManager.registerLifeCycleTask(new (d("containers/cpu-max-stats"))());
      }
      if (value.config.enableRcon) {
        value.setPreset("command", new (d("instances/commands/rcon-send-command"))(undefined, value.rconClientFactory));
      }
      if (value.config.type.includes(instanceConfigModule.TYPE_MINECRAFT_JAVA)) {
        value.setPreset("refreshPlayers", new (d("instances/query/minecraft-java-ping"))());
        value.lifeCycleTaskManager.registerLifeCycleTask(new (d("instances/lifecycle/get-player-refresh"))());
      }
      instance8.applyInstanceTypeModules(value);
    }
  }

  __fly_exp_0 = FunctionDispatcher;
}
const __fly_api = {
  default: __fly_exp_0,
};
export default __fly_api;
