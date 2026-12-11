/**
 * core/log — 统一日志（唯一入口）
 *
 * 之前扩展包日志写法混用：
 *   · console.log / console.warn（进不了插件日志文件）
 *   · 自己拼前缀写文件
 *   · 静默吞掉
 *
 * 现在统一：有宿主 logger 就用（进 engine.log），没有就 console（带前缀）。
 * 永不抛：日志失败不影响业务。
 */

const PREFIX = '[bnn-custom]';

function safe(fn, ...args) {
  try { fn(...args); } catch { /* 日志绝不影响业务 */ }
}

/**
 * 造一个带模块名的 logger。
 *
 * @param {string} moduleName
 * @param {object} [sink] 宿主 logger（info/warn/error/debug）
 * @returns {{info:Function, warn:Function, error:Function, debug:Function}}
 */
export function makeLogger(moduleName, sink) {
  const tag = PREFIX + (moduleName ? '[' + moduleName + ']' : '');
  const route = (level) => (msg) => {
    const line = tag + ' ' + String(msg);
    if (sink && typeof sink[level] === 'function') { safe(sink[level], line); return; }
    const fn = level === 'error' ? console.error : (level === 'warn' ? console.warn : console.log);
    safe(fn, line);
  };
  return {
    info: route('info'),
    warn: route('warn'),
    error: route('error'),
    debug: route('debug'),
  };
}

/** 取上下文里的 logger（没有就用带前缀的 console）。 */
export function loggerOf(ctx, moduleName) {
  const sink = ctx?.logger;
  return makeLogger(moduleName, sink);
}
