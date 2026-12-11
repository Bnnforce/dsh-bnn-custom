# bnn-custom

> 爱莉希雅 QQ 机器人的**扩展包**：23 个斜杠命令、13 个扩展工具、10 张卡片、
> 若干 hooks。数据与算法都在主插件 `dsh-bnnbot`，这里只做「怎么跟她说话」。

## 一、它和主插件怎么分工

```
群友发 /签到
  → 本包 commands/签到.mjs（薄壳：取参数 → 调能力 → 回复）
  → caps()² 主插件算积分、查余额
  → 本包渲染卡片或文本
```

| 仓库 | 负责 |
|---|---|
| `dsh-bnnbot` | 数据、算法、账本、任务 |
| **本包** | 命令、卡片、hooks、扩展工具 |

## 二、能玩什么

| 命令 | 玩法 |
|---|---|
| `/签到` | 每日签到，+5 分，直接结算（不用点按钮），发带 5 个按钮的卡片 |
| `/抽签` | 每日一签，签文由「日期 + openid」固定，重刷同一支 |
| `/猜拳` | 石头剪刀布，赢 +2 / 平 0 / 输 −1 |
| `/骰子` | 不带参数发卡片（可连点）；`/骰子 2d6` 指定表达式 |
| `/抽奖` | 30 分一次，可能中图 / 返 5·25·80 分 / 没中 |
| `/结缘` | 加权随机抽群友（被抽中过的权重低），出缘分值、档位、判词 |
| `/排行榜` | 积分榜 |
| `/积分` | 查自己余额与今日进度 |
| `/玩法` | 列出所有玩法与剩余次数 |

## 三、能看什么

| 命令 | 内容 |
|---|---|
| `/群史` | 群的历史事件与叙述 |
| `/日记` | 她某天写的日记 |
| `/回忆录` | 按最近 N 天消息生成一段叙述 |
| `/小传` | 某位群友的人物小传 |
| `/黑话` | 群内黑话本 |
| `/群友生日查询` | 生日档 |
| `/去年今天` | 去年同一天的群消息 |
| `/日历` | 最近的事件日历 |
| `/状态` | 运行状态与体检 |
| `/memcheck` | 内存与缓存占用（排查用） |

## 四、能做什么

| 命令 | 作用 |
|---|---|
| `/人格切换` | 切换她在这个群的人格 |
| `/唤醒` | 主动唤醒一次 |
| `/来张图` | 随机美图 |
| `/看` | B 站视频解析 |
| `/dshapi` | 调 DSH 接口（调试） |
| `/会话列表` `/子会话` | 会话管理 |

## 五、扩展工具（13 个，给模型调）

| 工具 | 用途 |
|---|---|
| `her_diary` | 读她的日记 |
| `her_slang` | 读群内黑话 |
| `her_taste` | 读她的人生清单 |
| `group_history` | 群消息存档检索 |
| `group_members` | 成员台账 |
| `group_birthday` | 生日档 |
| `memory_query` | 群记忆查询 |
| `bili_watch` | B 站订阅 |
| `work_fact` | 工作事实核对 |
| `vote` | 投票 |
| `session_create` | 建子会话 |
| `self_restart` | 重启（主人） |
| `bing_search` | 已停用占位（防示例回填） |

## 六、卡片

10 张 botplay 卡片：签到、抽签、猜拳、骰子、结缘、排行榜、日历、来张图、人格切换、游乐场。

按钮统一契约：`{ id, label, style: 1, botAction: { type: "reply_text", text: "" } }`，
一个按钮都不给 QQ 会拒发，所以失败分支也要给兜底按钮。

## 七、代码组织（一体化约定）

```
lib/core/        ← 唯一入口，新代码只用这些
  command.mjs    defineCommand  命令包装（自动错误兜底）
  tool.mjs       defineTool     工具包装（自动返回规整）
  reply.mjs      reply/replyCard 回复（markdown 优先，文本兜底）
  card.mjs       setCard/cardOf  卡片写入
  config.mjs     readJsonSafe    配置读取（带缓存）
  log.mjs        makeLogger      日志
lib/points/      积分适配（先问主插件，拿不到才本地算）
lib/pairing/     结缘适配
lib/pure/        纯函数（时区、卡片主题、文案池…）
commands/        23 个命令
botplay/         10 张卡片
tools/           13 个扩展工具
hooks/           启动钩子
```

**写新命令**：

```js
import { defineCommand } from '../lib/core/command.mjs';
import { reply } from '../lib/core/reply.mjs';

export default defineCommand({
  name: ['打招呼', 'hi'],
  async run(ctx) {
    return reply(ctx, '你好呀。');
  },
});
```

## 八、安装

```bash
dsh plugin add bnn-custom
```

装完把 `extension-packs/bnn-custom/` 放到 qqbot 的数据根下（安装脚本会做）。

> ⚠️ `botplay/` 必须同时存在于 `extension-packs/` 和 `.qqbot-extensions/`：
> qqbot 的卡片加载器只读后者。commands/hooks/tools 则**只能**在前者，两份会重复注册。

## 九、卸载

```bash
dsh plugin remove bnn-custom
```

数据不受影响（都在主插件的数据根里）。

## 十、验收

```bash
node test/run.mjs                        # 5 个用例
node scripts/check-command-output.mjs    # 命令不许静默
node scripts/verify-algo-sync.mjs        # 算法与主插件一致
```

## 许可

MIT
