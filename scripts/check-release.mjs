#!/usr/bin/env node
/**
 * check-release.mjs — 发版前一致性检查（工业化收尾）
 *
 * 查五件事：
 *   ① 两处版本号一致（package.json / qqbot-pack.json）
 *   ② CHANGELOG 里有当前版本条目
 *   ③ 四件套文档存在（LICENSE / PRIVACY / THIRD-PARTY / SECURITY）+ README
 *   ④ README 有「安装」「卸载」「已知限制」三节
 *   ⑤ lib/ 里没有 TODO/FIXME（不许带着待办发版）
 *
 * 用法：node scripts/check-release.mjs
 * 退出码：0 / 1
 */

import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
let failed = 0;
const bad = (m) => { failed += 1; console.log('  ✗ ' + m); };
const good = (m) => console.log('  ✓ ' + m);

const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const pack = JSON.parse(readFileSync(join(ROOT, 'qqbot-pack.json'), 'utf8'));

if (pkg.version === pack.version) good('两处版本一致：' + pkg.version);
else bad('版本不一致：package.json ' + pkg.version + ' vs qqbot-pack.json ' + pack.version);

const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');
if (changelog.includes(pkg.version)) good('CHANGELOG 有 ' + pkg.version + ' 条目');
else bad('CHANGELOG 缺当前版本条目：' + pkg.version);

for (const f of ['LICENSE', 'PRIVACY.md', 'THIRD-PARTY.md', 'SECURITY.md', 'README.md']) {
  if (!existsSync(join(ROOT, f))) bad('缺文档：' + f);
}
good('四件套文档齐全');

const readme = readFileSync(join(ROOT, 'README.md'), 'utf8');
for (const sec of ['## 安装', '## 卸载', '## 已知限制']) {
  if (!readme.includes(sec)) bad('README 缺章节：' + sec);
}
good('README 有安装/卸载/已知限制');

const scan = (dir) => {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules') continue;
    const abs = join(dir, name);
    if (statSync(abs).isDirectory()) { scan(abs); continue; }
    if (!/\.mjs$/.test(name)) continue;
    const src = readFileSync(abs, 'utf8');
    if (/^\s*(\/\/|\*).*\b(TODO|FIXME)\b/m.test(src)) bad('lib 里有 TODO/FIXME：' + abs.replace(ROOT + '/', ''));
  }
};
scan(join(ROOT, 'lib'));

console.log('');
console.log(failed ? '结果：' + failed + ' 个问题（见 ✗）' : '结果：发版检查通过');
if (failed) process.exitCode = 1;
