/**
 * core/config — 统一配置读取（唯一入口）
 *
 * 之前扩展包里读配置有 4 种写法：
 *   · readExtConfig(...)
 *   · loadCfg(dataRoot)
 *   · readFileSync(join(...'game-config.json')) + JSON.parse + try/catch
 *   · 直接读 ctx.config
 *
 * 现在统一走这里。原则：
 *   · 读不到 = 默认值，绝不抛
 *   · 坏 JSON = 默认值 + 一条 warn
 *   · 结果按 path 缓存（同一进程内不重复读盘）
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const CACHE = new Map();

/**
 * 读 JSON 文件，失败返回默认值。
 *
 * @param {string} file 绝对路径
 * @param {any} fallback
 * @param {{log?:Function}} [opts]
 * @returns {any}
 */
export function readJsonSafe(file, fallback = null, opts = {}) {
  if (CACHE.has(file)) return CACHE.get(file);
  let out = fallback;
  try {
    if (file && existsSync(file)) {
      out = JSON.parse(readFileSync(file, 'utf8'));
    }
  } catch (e) {
    try { opts.log?.('[config] 读坏 ' + file + '：' + (e instanceof Error ? e.message : String(e))); } catch { /* ignore */ }
    out = fallback;
  }
  CACHE.set(file, out);
  return out;
}

/**
 * 读配置并合并默认值（浅合并）。
 *
 * @param {string} file
 * @param {object} defaults
 * @param {{log?:Function}} [opts]
 * @returns {object}
 */
export function loadConfig(file, defaults = {}, opts = {}) {
  const raw = readJsonSafe(file, {}, opts);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ...defaults };
  return { ...defaults, ...raw };
}

/** 清缓存（测试用）。 */
export function resetConfigCache() {
  CACHE.clear();
}

/**
 * 从卡片/命令上下文取插件配置（ctx.config 是宿主注入的扩展设置）。
 *
 * @param {object} ctx
 * @returns {object}
 */
export function configOf(ctx) {
  const c = ctx?.config;
  return c && typeof c === 'object' ? c : {};
}
