#!/bin/sh
# scripts/check.sh — 本包唯一检查入口（语法 / 双树 / 开源 / 单测）
#
# 为什么用 sh 而不是 node：这是给人和 CI 的统一入口，保持简单。
# 注意：本包所在机器没有包管理器，所以全部用内置能力。
#
# 用法：sh scripts/check.sh
# 退出码：0 全绿 / 1 有问题

set -u
cd "$(dirname "$0")/.." || exit 1
ROOT=$(pwd)
BOT=$(cd "$ROOT/../../.." && pwd)
FAIL=0
LOGD="$ROOT/tmp/check"
mkdir -p "$LOGD" || { echo "无法创建 $LOGD"; exit 1; }

say() { printf '%s\n' "$*"; }
bad() { printf '  ✗ %s\n' "$*"; FAIL=1; }

say '① 语法检查'
if node scripts/check-syntax.mjs >/dev/null 2>&1; then
  say '  ✓ 全部 .mjs 语法通过'
else
  bad '语法检查失败（跑 node scripts/check-syntax.mjs 看详情）'
fi

say '② 双树一致性（同名文件内容必须一致）'
if node "$BOT/scripts/check-pack-consistency.mjs" >$LOGD/consistency.log 2>&1; then
  say "  ✓ $(grep -o '同名 [0-9]*' $LOGD/consistency.log | head -1) 内容一致"
else
  bad '双树不一致（跑 node scripts/check-pack-consistency.mjs 看详情）'
  tail -5 $LOGD/consistency.log | sed 's/^/    /'
fi

say '③ 开源合规'
if node "$BOT/scripts/check-opensource.mjs" >$LOGD/oss.log 2>&1; then
  say '  ✓ 0 个问题'
else
  bad '开源合规有问题（跑 node scripts/check-opensource.mjs 看详情）'
  tail -5 $LOGD/oss.log | sed 's/^/    /'
fi

say '④ 单测'
if node test/run.mjs >$LOGD/test.log 2>&1; then
  say "  ✓ $(tail -3 $LOGD/test.log | grep 合计)"
else
  bad '单测失败（跑 node test/run.mjs 看详情）'
  tail -8 $LOGD/test.log | sed 's/^/    /'
fi

say '⑤ 发版一致性（版本/CHANGELOG/文档/卫生）'
if node scripts/check-release.mjs >"$LOGD/release.log" 2>&1; then
  say '  ✓ 发版检查通过'
else
  bad '发版检查失败（跑 node scripts/check-release.mjs 看详情）'
  tail -8 "$LOGD/release.log" | sed 's/^/    /'
fi

say ''
if [ "$FAIL" -eq 0 ]; then say '结果：全部通过'; else say '结果：有问题，见上面的 ✗'; fi
[ "$FAIL" -eq 0 ] && rm -rf "$LOGD" 2>/dev/null
exit "$FAIL"
