/**
 * 容器标签/命名常量与工具（containers 模块）。
 */

const FLYMANAGER_CONTAINER_LABEL = "flymanager.instance.uuid";
const LEGACY_CONTAINER_LABEL = "mcsmanager.instance.uuid";
const FLYMANAGER_CONTAINER_PREFIX = "FM";

function formatDefaultContainerName(value: string): string {
  return FLYMANAGER_CONTAINER_PREFIX + "-" + value.slice(0, 6);
}

function getFlyManagerContainerLabel(labels: Record<string, string> = {}): string | undefined {
  return labels[FLYMANAGER_CONTAINER_LABEL] || labels[LEGACY_CONTAINER_LABEL];
}

let __fly_exp_0;
let __fly_exp_1;
let __fly_exp_2;
let __fly_exp_3;
let __fly_exp_4;
{
  __fly_exp_0 = FLYMANAGER_CONTAINER_LABEL;
  __fly_exp_1 = LEGACY_CONTAINER_LABEL;
  __fly_exp_2 = FLYMANAGER_CONTAINER_PREFIX;
  __fly_exp_3 = formatDefaultContainerName;
  __fly_exp_4 = getFlyManagerContainerLabel;
}
const __fly_api = {
  FLYMANAGER_CONTAINER_LABEL: __fly_exp_0,
  LEGACY_CONTAINER_LABEL: __fly_exp_1,
  FLYMANAGER_CONTAINER_PREFIX: __fly_exp_2,
  formatDefaultContainerName: __fly_exp_3,
  getFlyManagerContainerLabel: __fly_exp_4,
};
export default __fly_api;
