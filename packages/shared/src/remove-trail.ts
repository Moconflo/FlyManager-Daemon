/**
 * removeTrail（shared 模块）。
 */

function removeTrail(text: string, suffix: string): string {
  const length = text.length - suffix.length;
  if (text.endsWith(suffix)) {
    return text.substring(0, length);
  }
  return text;
}

let __fly_exp_0;
{
  __fly_exp_0 = removeTrail;
}
const __fly_api = {
  removeTrail: __fly_exp_0,
};
export default __fly_api;
