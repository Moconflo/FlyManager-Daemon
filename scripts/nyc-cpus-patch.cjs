/* Termux/部分环境 os.cpus() 返回空数组，nyc 会把并发度算成 0；此 preload 兜底。 */
"use strict";
const os = require("os");
const original = os.cpus.bind(os);
os.cpus = () => {
  const list = original();
  return list.length > 0 ? list : [{}];
};
