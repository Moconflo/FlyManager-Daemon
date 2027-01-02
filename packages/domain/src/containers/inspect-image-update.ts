/**
 * 检查实例镜像是否有更新（containers 模块）。
 */
import type { InstanceImageUpdateResult, InstanceRuntime } from "@flymanager/contracts/types";

/** inspectInstanceImageUpdate 看到的实例对象。 */
interface ImageUpdateTarget {
  config: { processType?: string; docker: { image?: string | undefined } };
  process?:
    | (NonNullable<InstanceRuntime["process"]> & {
        container?: { inspect(): Promise<{ State: { Running?: unknown }; Image?: string }> };
        containerWrapper?: { imageOverride?: unknown };
      })
    | undefined;
  status(): number;
}

let __fly_exp_0;
{
  __fly_exp_0 = async function inspectInstanceImageUpdate(
    ctx: ImageUpdateTarget,
    callback: (image: string) => Promise<{ Id?: string }>
  ): Promise<InstanceImageUpdateResult> {
    if (ctx.config.processType !== "docker" || ctx.status() !== 3) {
      return { status: "not_applicable" };
    }
    const process = ctx.process;
    const image = ctx.config.docker.image;
    if (!process?.container || !image || process.containerWrapper?.imageOverride) {
      return { status: "unknown" };
    }
    try {
      const [inspectResult, latest] = await Promise.all([process.container.inspect(), callback(image)]);
      if (
        ctx.process === process &&
        ctx.status() === 3 &&
        ctx.config.docker.image === image &&
        inspectResult.State.Running &&
        inspectResult.Image &&
        latest.Id
      ) {
        return {
          status: inspectResult.Image === latest.Id ? "current" : "available",
          currentImageId: inspectResult.Image,
          latestImageId: latest.Id,
        };
      }
      return { status: "unknown" };
    } catch {
      return { status: "unknown" };
    }
  };
}
const __fly_api = {
  inspectInstanceImageUpdate: __fly_exp_0,
};
export default __fly_api;
