/** 兼容包装：实现位于 @flymanager/platform/docker-client，保留原模块 specifier 以便测试夹具替换。 */
import platformModule from "@flymanager/platform/docker-client";
import type { DockerClientLike } from "@flymanager/platform/docker-client";

export type { DockerClientLike };

export default platformModule;
