/**
 * global-store.mjs — 进程内 globalThis Map 仓库（唯一实现）
 *
 * 为什么放在 globalThis：热刷（reload）后模块实例会换，但内存状态要接着用。
 *
 * 用法：每个模块自己定义 Symbol 当命名空间，别共用同一个：
 *   const KEY = Symbol.for('qqbot.followup-window.v1');
 *   const store = () => mapFor(KEY);
 *
 * @module bnn-custom/pure/global-store
 */

/**
 * 取（或初始化）某个 Symbol 对应的 Map。
 *
 * @param {symbol} key
 * @returns {Map}
 */
export function mapFor(key) {
  let m = globalThis[key];
  if (!(m instanceof Map)) {
    m = new Map();
    globalThis[key] = m;
  }
  return m;
}
