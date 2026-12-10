/**
 * plugin/installer.js — 扩展包作为「DSH 插件」的安装入口
 *
 * 为什么要这一层：扩展包本身不是 DSH 插件（它是 qqbot 的扩展包），
 * 无法用 `dsh plugin add` 安装。这里把它包成一个 DSH 插件：
 * 安装后第一次加载时，自动把扩展文件铺到 qqbot 的扩展目录。
 *
 * 行为：
 *   · 默认**只补缺失文件**（不动你改过的）
 *   · config.force = true 才覆盖
 *   · 目标目录 = config.qqbotDataRoot / env QQBOT_DATA_ROOT / {cwd}/Bot/dshqqbot
 *
 * @module bnn-custom/plugin/installer
 */

import { existsSync, mkdirSync, copyFileSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const name = 'bnn-custom';

/** 包根（plugin/ 的上一级）。 */
const PKG_ROOT = dirname(dirname(fileURLToPath(import.meta.url)));

/** 要铺到 qqbot 扩展目录的条目（不包含 DSH 自己的 plugin/ 与测试）。 */
const COPY_ENTRIES = [
  'inbound', 'outbound', 'hooks', 'commands', 'tools', 'botplay',
  'lib', 'templates', 'docs',
  'qqbot-pack.json', 'package.json', 'README.md', 'CHANGELOG.md',
  'LICENSE', 'PRIVACY.md', 'SECURITY.md', 'THIRD_PARTY.md', 'THIRD-PARTY.md', 'THIRD-PARTY-NOTICES.md',
];

/** 永远不铺的目录。 */
const SKIP_DIRS = new Set(['node_modules', '.git', 'test', 'scripts', 'tmp', '.tmp', 'plugin']);

/**
 * 解析 qqbot 数据根。
 *
 * @param {object} [config]
 * @returns {string}
 */
export function resolveDataRoot(config = {}) {
  const fromCfg = String(config.qqbotDataRoot || '').trim();
  if (fromCfg) return fromCfg;
  const fromEnv = String(process.env.QQBOT_DATA_ROOT || '').trim();
  if (fromEnv) return fromEnv;
  const ws = String(process.env.DSH_WORKSPACE || process.cwd() || '').trim();
  return join(ws, 'Bot', 'dshqqbot');
}

/**
 * 递归复制（默认不覆盖已存在文件）。
 *
 * @returns {{copied:number, skipped:number}}
 */
function copyTree(src, dst, force) {
  let copied = 0;
  let skipped = 0;
  if (!existsSync(src)) return { copied, skipped };
  const st = statSync(src);
  if (st.isFile()) {
    if (existsSync(dst) && !force) return { copied: 0, skipped: 1 };
    mkdirSync(dirname(dst), { recursive: true });
    copyFileSync(src, dst);
    return { copied: 1, skipped: 0 };
  }
  mkdirSync(dst, { recursive: true });
  for (const name of readdirSync(src)) {
    if (SKIP_DIRS.has(name)) continue;
    const r = copyTree(join(src, name), join(dst, name), force);
    copied += r.copied;
    skipped += r.skipped;
  }
  return { copied, skipped };
}

/**
 * 安装（幂等）。
 *
 * @param {object} config
 * @returns {{ok:boolean, target:string, copied:number, skipped:number, version:string}}
 */
export function install(config = {}) {
  const dataRoot = resolveDataRoot(config);
  const target = join(dataRoot, 'extension-packs', 'bnn-custom');
  mkdirSync(target, { recursive: true });
  const pkg = (() => {
    try { return JSON.parse(readFileSync(join(PKG_ROOT, 'package.json'), 'utf8')); } catch { return {}; }
  })();
  const force = config.force === true;
  let copied = 0;
  let skipped = 0;
  for (const entry of COPY_ENTRIES) {
    const src = join(PKG_ROOT, entry);
    if (!existsSync(src)) continue;
    const r = copyTree(src, join(target, entry), force);
    copied += r.copied;
    skipped += r.skipped;
  }
  writeFileSync(join(target, 'install.json'), JSON.stringify({
    version: String(pkg.version || ''),
    installedAt: new Date().toISOString(),
    copied, skipped, force,
  }, null, 2) + '\n', 'utf8');
  return { ok: true, target, copied, skipped, version: String(pkg.version || '') };
}

/**
 * DSH 插件入口。
 *
 * @param {object} ctx cordis 上下文
 * @param {object} [config]
 */
export function apply(ctx, config = {}) {
  const logger = (ctx && ctx.logger) || console;
  try {
    const r = install(config);
    logger.info?.('[bnn-custom] 扩展包已铺到 ' + r.target + '（复制 ' + r.copied + '，跳过已存在 ' + r.skipped + '，版本 ' + r.version + '）');
    logger.info?.('[bnn-custom] 若是首次安装，请在 DSH 里启用 QQ 机器人插件并重启一次，qqbot 才会加载扩展。');
  } catch (e) {
    logger.error?.('[bnn-custom] 铺扩展失败：' + (e instanceof Error ? e.message : String(e)));
  }
}

export default { name, apply, install, resolveDataRoot };
