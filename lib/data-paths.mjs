/**
 * data-paths.mjs — 扩展包侧的「注册表路径」只读入口（新增，2026-12-10）
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 为什么加这个文件
 *
 * 扩展包现在把数据写到 {EXT_DATA}/<写死的子目录名>（group-memory、msg-archive…）。
 * 而 dsh-bnnbot 那边已经有一份「注册表说了算」的路径（Bot/用户数据/…）。
 * 两套并存 = 同一个数据两个位置，迟早打架。
 *
 * 这个文件是**桥**：把注册表的路径暴露给扩展包用，但**不改任何现有调用**。
 * 迁移方式：把某个 lib 模块里的写死路径换成 `kindPath('xxx')`，一次一个。
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * 安全纪律
 *
 *   · **自足**：读不到注册表就返回 null，调用方自己回退旧路径（不能因为插件没装就崩）
 *   · **只读**：本文件不写盘、不建目录
 *   · **零副作用**：不 import 任何插件模块（跨包耦合会断）
 *
 * @module bnn-custom/lib/data-paths
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { EXT_DATA } from './pack-paths.mjs';

/** 注册表位置：{workspace}/Bot/用户数据/_registry.json（DATA_DIR 往上 3 级） */
export function registryFile() {
  try {
    // {workspace}/Bot/dshqqbot/.qqbot-extensions/data → 上 4 级 = {workspace}
    // 直接用 EXT_DATA（pack-paths），不 import dirs.mjs —— 否则 dirs→data-paths→dirs 循环，
    // 初始化顺序会让 readRegistry 在 POINTS_ROOT 求值时拿不到 DATA_DIR（实测返回 fallback）。
    const workspace = dirname(dirname(dirname(dirname(EXT_DATA))));
    return join(workspace, 'Bot', '用户数据', '_registry.json');
  } catch {
    return '';
  }
}

/** 读注册表（缺失/损坏返回 null）。 */
export function readRegistry() {
  try {
    const file = registryFile();
    if (!file || !existsSync(file)) return null;
    const raw = JSON.parse(readFileSync(file, 'utf8'));
    return raw && typeof raw === 'object' && raw.version === 1 ? raw : null;
  } catch {
    return null;
  }
}

/** 注册表根目录。 */
export function userDataRoot() {
  const file = registryFile();
  return file ? dirname(file) : '';
}

/**
 * kind → 绝对路径（读不到返回 null）。
 *
 * @param {string} kindId
 * @param {object} [reg] 可传入已读的注册表，避免重复读盘
 * @returns {string|null}
 */
export function kindPath(kindId, reg) {
  const r = reg || readRegistry();
  if (!r) return null;
  const e = r.kinds && r.kinds[kindId];
  if (!e || typeof e.path !== 'string' || !e.path || e.path.includes('..')) return null;
  return join(userDataRoot(), e.path);
}

/**
 * 状态/配置/日志类条目 → 绝对路径（读不到返回 null）。
 *
 * @param {'states'|'configs'|'logs'|'caches'} section
 * @param {string} id
 * @param {object} [reg]
 * @returns {string|null}
 */
export function fileOf(section, id, reg) {
  const r = reg || readRegistry();
  if (!r) return null;
  const box = r[section];
  const e = box && box[id];
  if (!e || typeof e.path !== 'string' || !e.path || e.path.includes('..')) return null;
  return join(userDataRoot(), e.path);
}

/**
 * 开关：默认 **开启**（走注册表路径）。
 *
 * 2026-12-10 翻转：迁移完成的快照已覆盖旧位置全部内容，且旧位置自迁移后无写入
 * （实测：旧位置最新 mtime 12-10 09:55，迁移时间 12:58）。
 * 所以默认切到注册表是安全的。要退回旧位置：BNN_DATA_FROM_REGISTRY=0
 */
export function fromRegistry() {
  const v = String(process.env.BNN_DATA_FROM_REGISTRY ?? '').trim();
  if (v === '0') return false;
  return true;
}

/**
 * 解析某个 kind 的根目录。
 *
 * 默认返回 fallback（旧位置）—— **零行为变化**。
 * 打开开关（BNN_DATA_FROM_REGISTRY=1）且注册表可用时，返回注册表路径。
 *
 * 为什么做成开关而不是直接切：切换等于 cutover，必须和插件的 readPrefer 同步翻，
 * 否则一边写新、一边读旧 = 读到过期数据。开关让「切」变成一个原子动作。
 *
 * @param {string} kindId
 * @param {string} fallback 旧位置
 * @returns {string}
 */
export function resolveKind(kindId, fallback) {
  if (!fromRegistry()) return fallback;
  const p = kindPath(kindId);
  return p || fallback;
}

/**
 * 自检：注册表里每个 kind 能不能解析成路径。
 *
 * @returns {{ok:boolean, root:string, total:number, resolved:number, missing:string[]}}
 */
export function selfCheck() {
  const reg = readRegistry();
  if (!reg) return { ok: false, root: '', total: 0, resolved: 0, missing: ['注册表不存在或不可解析'] };
  const ids = Object.keys(reg.kinds || {});
  const missing = [];
  let resolved = 0;
  for (const id of ids) {
    const p = kindPath(id, reg);
    if (p) resolved += 1;
    else missing.push(id);
  }
  return { ok: missing.length === 0, root: userDataRoot(), total: ids.length, resolved, missing };
}
