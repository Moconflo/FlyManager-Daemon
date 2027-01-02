import __fly_random_0 from "@flymanager/runtime-ports/random";
import type { RandomPort } from "@flymanager/contracts/types";
import __fly_ext_0 from "../platform/file-system.js";
import __fly_ext_1 from "path";
/**
 * 环境（镜像/容器/网络）路由（containers 模块）。
 */

/** dockerode 客户端在本模块用到的面。 */
interface DockerClient {
  listImages(): Promise<unknown>;
  listContainers(): Promise<unknown>;
  listNetworks(): Promise<unknown>;
  getImage(imageId: string): { remove(): Promise<unknown> } | undefined;
}

/** fs-extra 在本模块用到的面。 */
interface FsExtraLike {
  writeFile(target: string, data: unknown, options: { encoding: string; mode: number; flag: string }): Promise<void>;
  mkdirSync(target: string, options: { recursive?: boolean; mode?: number }): void;
  remove(target: string): Promise<void>;
}

/** environment/* 路由请求体。 */
interface EnvironmentAck {
  dockerFile: string;
  name: string;
  tag: string;
  imageId: string;
}

interface NavigationRouter {
  routerApp: {
    on(event: string, handler: (payload: unknown, ack: EnvironmentAck) => unknown): void;
  };
}

import type { GlobalConfigurationInstance } from "../platform/global-config.js";
import __fly_dep_0 from "../shared/app-error.js";
import __fly_dep_2 from "../platform/i18next-translate.js";
import __fly_dep_3 from "../containers/max-builder-progress.js";
import __fly_dep_4 from "../shared/socket-packet-response.js";
import __fly_dep_5 from "../platform/log4js-max-log.js";
import __fly_dep_6 from "../platform/summarize-for-log.js";
import __fly_dep_7 from "../security/secret-configured-log.js";

let __fly_exp_0;
{
  const AppError = __fly_dep_0.AppError;

  const i18n = __fly_dep_2;
  const docker = __fly_dep_3;
  const socketBase = __fly_dep_4;
  function register(
    routerApp: NavigationRouter["routerApp"],
    services?: { globalConfiguration?: GlobalConfigurationInstance; random?: RandomPort }
  ): void {
    const navigation = { routerApp };
    const random = services?.random ?? __fly_random_0;
    const globalConfiguration = services?.globalConfiguration;
    if (!globalConfiguration)
      throw new AppError("SERVICE_NOT_CONFIGURED", "[server/docker-module] globalConfiguration service is required");
    const socket = {
      ...socketBase,
      response: (payload: unknown, data: unknown): void => socketBase.response(payload, data),
      msg: (payload: unknown, event: string, data: unknown): void => socketBase.msg(payload, event, data),
      responseError: (session: unknown, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.responseError(session, err, options, globalConfiguration),
      error: (session: unknown, event: string, err: unknown, options?: { disablePrint?: boolean }): void =>
        socketBase.error(session, event, err, options, globalConfiguration),
    };

    const fsExtra = __fly_ext_0 as unknown as FsExtraLike;
    const path = __fly_ext_1;
    const logModule = __fly_dep_5;
    const log = logModule;
    const logSanitize = __fly_dep_6;
    const utils = __fly_dep_7;

    const getDocker = (): DockerClient => new docker.DockerManager().getDocker();

    async function respondDocker(
      payload: unknown,
      action: (client: DockerClient) => Promise<unknown>,
      mapError: (err: unknown) => unknown = (err) => err
    ): Promise<void> {
      try {
        socket.response(payload, await action(getDocker()));
      } catch (err) {
        socket.responseError(payload, mapError(err));
      }
    }

    async function removeWorkspace(dir: string): Promise<void> {
      try {
        await fsExtra.remove(dir);
      } catch (err) {
        log.default.warn("Unable to remove Docker image build workspace", utils.safeErrorLogMetadata(err));
      }
    }

    navigation.routerApp.on("environment/images", async (payload: unknown) => {
      await respondDocker(
        payload,
        async (client) => client.listImages(),
        () => i18n.$t("TXT_CODE_environment_router.dockerInfoErr")
      );
    });
    navigation.routerApp.on("environment/containers", async (payload: unknown) => {
      await respondDocker(payload, async (client) => client.listContainers());
    });
    navigation.routerApp.on("environment/networkModes", async (payload: unknown) => {
      await respondDocker(payload, async (client) => client.listNetworks());
    });

    navigation.routerApp.on("environment/new_image", async (payload: unknown, ack: EnvironmentAck) => {
      try {
        const dockerFile = ack.dockerFile;
        const name = ack.name;
        const tag = ack.tag;
        const workspace = (() => {
          const id = random.uuid();
          const tmpRoot = path.normalize(path.join(process.cwd(), "tmp"));
          const dir = path.normalize(path.join(tmpRoot, id));
          fsExtra.mkdirSync(tmpRoot, { recursive: true, mode: 448 });
          fsExtra.mkdirSync(dir, { mode: 448 });
          return { dir, dockerfile: path.normalize(path.join(dir, "Dockerfile")) };
        })();
        try {
          await fsExtra.writeFile(workspace.dockerfile, dockerFile, { encoding: "utf-8", mode: 384, flag: "wx" });
        } catch (err) {
          await removeWorkspace(workspace.dir);
          throw err;
        }
        log.default.info(
          i18n.$t("TXT_CODE_environment_router.crateImage", {
            name,
            tag,
            dockerFileText: logSanitize.summarizeTextForLog(dockerFile),
          })
        );
        socket.response(payload, true);
        void (async () => {
          const imageTag = name + ":" + tag;
          try {
            await new docker.DockerManager().startBuildImage(workspace.dir, imageTag);
            log.default.info(i18n.$t("TXT_CODE_environment_router.crateSuccess", { name, tag }));
          } catch (err) {
            log.default.info(
              i18n.$t("TXT_CODE_environment_router.crateErr", {
                name,
                tag,
                error: utils.safeErrorLogMetadata(err),
              })
            );
          } finally {
            await removeWorkspace(workspace.dir);
          }
        })();
      } catch (err) {
        socket.responseError(payload, err);
      }
    });

    navigation.routerApp.on("environment/del_image", async (payload: unknown, ack: EnvironmentAck) => {
      try {
        const image = getDocker().getImage(ack.imageId);
        if (!image) {
          throw new AppError("DOCKER_MODULE_ERROR", "Image does not exist");
        }
        log.default.info(i18n.$t("TXT_CODE_environment_router.delImage", { imageId: ack.imageId }));
        await image.remove();
        socket.response(payload, true);
      } catch (err) {
        socket.responseError(payload, err);
      }
    });

    navigation.routerApp.on("environment/progress", async (payload: unknown) => {
      try {
        const progress: Record<string, number> = {};
        docker.DockerManager.builderProgress.forEach((value: number, key: string) => {
          progress[key] = value;
        });
        socket.response(payload, progress);
      } catch (err) {
        socket.responseError(payload, err);
      }
    });
  }
  __fly_exp_0 = register;
}
const __fly_api = {
  register: __fly_exp_0,
};
export default __fly_api;
