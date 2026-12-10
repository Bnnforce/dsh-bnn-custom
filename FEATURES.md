# 功能清单

## 命令（23 个）

签到、抽签、积分、排行榜、玩法、猜拳、骰子、抽奖、结缘、黑话、小传、回忆录、
群史、日记、状态、内存自检、去年今天、日历、看、来张图、唤醒、人格切换、群友生日查询。

## 玩法卡片（botplay/，11 个）

calendar、daily-checkin、dice、fortune、lib、pairing、persona-switch、
playground、points-board、random-image、rps。

## 钩子（hooks/）

人格注入（persona-from-file / persona-lint / persona-group-overlay）、
生日祝福、生活流提示、记忆关联提示、小传注入、roam 调度、心跳桥、
会话标题、群监控、黑话注入、工具安全门禁、版本守卫、指令冲突守卫。

## 模型工具（tools/，12 个）

bili_watch、bing_search、group-birthday、group_history、group_members、
her-diary、her-slang、her-taste、lib、memory_query、self_restart、
session_create、vote、work-fact。

## 事件（投给主插件）

`history.append`、`members.sync`、`mood.sample` → 主插件落库。

## 与主插件的能力边界

| 能力 | 在哪 |
|---|---|
| 积分账本、签到、抽签、猜拳、骰子、抽奖、结缘 | 主插件（扩展包调用） |
| 黑话读取/挖掘、小传、回忆录、群史、日记、生活流 | 主插件 |
| 卡片渲染、消息收发、命令解析 | 扩展包 |
| 生日祝福、人格注入、roam、场景 | 扩展包（需要 QQ 通道） |
