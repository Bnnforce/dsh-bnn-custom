#!/usr/bin/env node
/**
 * check-command-output.mjs — 防「命令静默」退化
 *
 * 命令通道 sendCmdResult 只发送：非空 string、或 { kind: text, content }。
 * ctx.card() / writeCard() 在命令上下文里不会被发送 => 用它们且返回空串 = 静默。
 */

import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const CMD_DIR = join(ROOT, 'commands');

const problems = [];
let scanned = 0;

for (const f of readdirSync(CMD_DIR)) {
  if (!f.endsWith('.mjs')) continue;
  scanned += 1;
  const src = readFileSync(join(CMD_DIR, f), 'utf8');
  const rows = src.split('\n');
  rows.forEach((line, i) => {
    const code = line.replace(/\/\/.*$/, '').replace(/^\s*\*.*$/, '');
    if (/ctx\??\.card\b|writeCard\s*\(/u.test(code)) {
      problems.push({ file: f, line: i + 1, text: line.trim() });
    }
  });
}

console.log('扫描命令文件: ' + scanned + ' 个');
if (problems.length === 0) {
  console.log('结果：没有命令在命令上下文里用 ctx.card / writeCard');
  process.exit(0);
}
console.log('结果：' + problems.length + ' 处违规（命令通道不会发送卡片，会导致静默）');
for (const p of problems) console.log('  · ' + p.file + ':' + p.line + '  ' + p.text);
console.log('');
console.log('修法：命令里改用 markdown 文本；卡片只走 botplay 的 fireCard / triggerCard。');
process.exit(1);
