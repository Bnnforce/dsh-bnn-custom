# 新人开发指南（扩展包）

> 扩展包跑在 qqbot 里，是**QQ 适配层**：命令、卡片、钩子。
> 真正的数据与算法在主插件 `dsh-bnnbot`，这里**不写数据**。

## 一、准备

扩展包不需要独立构建：装好 DSH + `@zaofan/dsh-qqbot` + `dsh-bnnbot` 后，
把本仓库内容放到 qqbot 的扩展目录（或用 `dsh plugin add bnn-custom` 自动铺）：

```
<工作区>/Bot/dshqqbot/extension-packs/bnn-custom/
```

验证语法：
```bash
for f in commands/*.mjs botplay/*.mjs hooks/*.mjs tools/*.mjs; do node --check "$f"; done
sh scripts/check.sh    # 若仓库里有
```

## 二、项目地图

| 目录 | 职责 |
|---|---|
| `inbound/` | 消息入口（含 `zzz-event-bridge.mjs` 投递事件给主插件） |
| `outbound/` | 出站清洗 |
| `commands/` | 23 个 QQ 命令，每个文件导出 `{ name, run }` |
| `botplay/` | 卡片玩法（纯数据 + 渲染函数） |
| `hooks/` | 生命周期钩子（人格注入、生日祝福、roam、安全门禁…） |
| `tools/` | 12+ 个模型工具 |
| `lib/pure/plugin-bridge.mjs` | `caps()` / `admin()` 取主插件能力 |
| `lib/data-paths.mjs` | 数据路径（注册表驱动，`fromRegistry()` 默认 true） |
| `plugin/installer.mjs` | DSH 插件入口（安装时把扩展铺到 qqbot） |

## 三、加一个命令

1. `commands/<名>.mjs`：
```js
export const name = '投票';
export async function run(ctx) {
  const caps = ctx.caps ?? {};
  const gid = String(caps.peerId ?? '');
  // 业务逻辑调主插件能力，不要在扩展包算/写
  const r = await ctx.caps?.votes?.create?.({ groupId: gid, ... });
}
```
2. 卡片输出走 `botplay/` 的渲染函数（不要手拼 markdown）
3. 权限：改数据类命令要判主人（`caps.user?.isOwner`）
4. `node --check commands/<名>.mjs`

## 四、加一个卡片玩法

1. `botplay/<名>.mjs`：导出 `{ name, labels, render(ctx) }`
2. 需要数据时只调 caps，不读文件
3. 别自己加积分（`payThenRun` 由调用方做，避免双扣）

## 五、加一个钩子

1. `hooks/<名>.mjs`：导出钩子对象（按现有钩子抄结构）
2. 只做 QQ 侧的事（注入人格、发消息、清理），数据写主插件
3. 停用旧钩子用改名 `.mjs.off`，不要直接删（留回滚）

## 六、委派规则（最重要）

```js
import { caps } from '../lib/pure/plugin-bridge.mjs';
const c = caps();
if (c && c.slang && typeof c.slang.read === 'function') {
  const r = c.slang.read(gid);   // 主插件在 → 用它的
  if (r) return r;
}
// 主插件不在 → 本地回落（只为不崩，不是为了跑得更好）
```

- **读**：优先 caps
- **写**：必须 caps（本地写会造成数据分裂，黑话确认就踩过：写旧目录导致不生效）
- 回落实现保留，但由 `check-duplicates.mjs` 盯着，不要越写越多

## 七、数据路径

一律用 `lib/data-paths.mjs`：
```js
import { resolvePath } from '../lib/data-paths.mjs';
const dir = resolvePath('content/votes', 'votes');
```
不要手拼 `Bot/人格/...`（旧路径，已迁到 `Bot/用户数据/`）。

## 八、提交前检查

```bash
for f in commands/*.mjs botplay/*.mjs hooks/*.mjs tools/*.mjs lib/**/*.mjs; do node --check "$f"; done
node test/run.mjs                      # 仓库自带 5 个用例
cd /storage/emulated/0/DSH/Bot/scripts
node check-duplicates.mjs              # 同类多实现
node check-pack-consistency.mjs        # 双树一致
node qqbot-preflight.mjs               # 全局门禁
```

## 九、守卫会拦什么

| 报错 | 原因 |
|---|---|
| 双树不一致 | 改了 `extension-packs/bnn-custom` 没同步 `.qqbot-extensions` |
| 同类多实现 | 复制了主插件算法到扩展包 |
| 私有路径/密钥 | 手拼 `Bot/人格` 或写死 token |
| 事件被拒 | 投递类型不对（只认 `message` / `member_join` / `member_leave` / `tick`） |

## 十、边界

- 扩展包做：命令解析、卡片渲染、消息收发、钩子
- 扩展包不做：数据读写、积分计算、权限判定（统一走 caps）
- 停用不要删：改 `.mjs.off` 并写进 CHANGELOG
