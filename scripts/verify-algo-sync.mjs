#!/usr/bin/env node
/**
 * verify-algo-sync.mjs — 扩展包算法与主插件一致性校验
 *
 * 一体化约定（2026-12-11）：
 *   玩法算法的**唯一源**是主插件 dsh-bnnbot。扩展包里标了
 *   `// @generated` 的函数是"产物"，只允许与主插件逐字一致。
 *
 * 为什么不是直接删掉扩展包那份：
 *   · 扩展包不是 npm 包，没有 node_modules 依赖机制
 *   · 跨包相对路径会断（扩展包在 Bot/dshqqbot，主插件在 ~/.dsh/plugins）
 *   · 插件不在时玩法要能降级跑
 *   所以采用「单一源 + 产物 + 一致性门禁」。
 *
 * 用法：node scripts/verify-algo-sync.mjs [--json]
 * 退出码：1 = 有漂移（有人只改了一边）
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const PACK_LIB = join(ROOT, 'lib');
const BIZ_LIB = process.env.BNN_PLUGIN_LIB
  || '/data/data/com.dsharnessmobile.shell/files/home/.dsh/plugins/dsh-bnnbot/lib';

function files(dir, ext, out = []) {
  let ns = [];
  try { ns = readdirSync(dir); } catch { return out; }
  for (const n of ns) {
    if (n === 'node_modules') continue;
    const f = join(dir, n);
    let st; try { st = statSync(f); } catch { continue; }
    if (st.isDirectory()) files(f, ext, out);
    else if (n.endsWith(ext)) out.push(f);
  }
  return out;
}

/** 抽 export function 的函数体（括号计数，跳过字符串与注释）。 */
function extractFns(src) {
  const out = [];
  const re = /export\s+(?:async\s+)?function\s+([A-Za-z0-9_]+)\s*\(/g;
  let m;
  while ((m = re.exec(src))) {
    const name = m[1];
    const open = src.indexOf('{', m.index);
    if (open < 0) continue;
    let depth = 0, i = open, inStr = null, inTpl = 0;
    for (; i < src.length; i += 1) {
      const c = src[i], prev = src[i - 1];
      if (inStr) { if (c === inStr && prev !== '\\') inStr = null; continue; }
      if (inTpl) { if (c === '`' && prev !== '\\') inTpl = 0; continue; }
      if (c === '"' || c === "'") { inStr = c; continue; }
      if (c === '`') { inTpl = 1; continue; }
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i += 1; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 1; continue; }
      if (c === '{') depth += 1;
      else if (c === '}') { depth -= 1; if (depth === 0) break; }
    }
    const head = src.slice(Math.max(0, m.index - 120), m.index);
    out.push({ name, body: src.slice(open, i + 1), generated: /@generated/.test(head) });
  }
  return out;
}

const norm = (s) => s.replace(/\s+/g, ' ').trim();

// 扩展包里标 @generated 的函数
const packFns = [];
for (const f of files(PACK_LIB, '.mjs')) {
  try { for (const fn of extractFns(readFileSync(f, 'utf8'))) if (fn.generated) packFns.push({ ...fn, file: relative(ROOT, f) }); }
  catch { /* ignore */ }
}

// 主插件同名函数
const bizMap = new Map();
for (const f of files(BIZ_LIB, '.js').concat(files(BIZ_LIB, '.mjs'))) {
  try { for (const fn of extractFns(readFileSync(f, 'utf8'))) if (!bizMap.has(fn.name)) bizMap.set(fn.name, { ...fn, file: relative(BIZ_LIB, f) }); }
  catch { /* ignore */ }
}

const drift = [];
const missing = [];
for (const p of packFns) {
  const b = bizMap.get(p.name);
  if (!b) { missing.push(p); continue; }
  if (norm(p.body) !== norm(b.body)) drift.push({ name: p.name, pack: p.file, biz: b.file });
}

if (process.argv.includes('--json')) {
  process.stdout.write(JSON.stringify({ checked: packFns.length, drift, missing }, null, 2) + String.fromCharCode(10));
  process.exit(drift.length ? 1 : 0);
}

console.log('@generated 函数: ' + packFns.length + ' 个');
console.log('主插件缺失: ' + missing.length + (missing.length ? ' -> ' + missing.map((x) => x.name).join(', ') : ''));
console.log('内容漂移: ' + drift.length);
drift.forEach((d) => console.log('  ✗ ' + d.name + '  pack=' + d.pack + '  biz=' + d.biz));

if (drift.length) {
  console.log('');
  console.log('结论：有人只改了一边。以主插件为准，把改动同步到扩展包。');
  process.exit(1);
}
console.log('');
console.log('✓ 扩展包算法与主插件逐字一致（单一源）');
