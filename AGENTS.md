# AGENTS.md — 给 AI 的仓库说明

这是 QQ 机器人的**扩展包**（qqbot 插件格式），不是普通 DSH 插件。
仓库里 `plugin/installer.mjs` 是 DSH 安装入口，其余目录由 qqbot 加载。

## 结构

```
plugin/installer.mjs   DSH 插件入口：把扩展铺到 qqbot/extension-packs
inbound/ outbound/     消息入口与出站
commands/              23 个命令（每个一个文件，导出元信息 + run）
botplay/               11 个卡片玩法（纯数据 + 渲染函数）
hooks/                 生命周期钩子
tools/                 12 个模型工具
lib/                   内部模块（data-paths、plugin-bridge、游戏核心）
templates/ docs/       模板与说明
qqbot-pack.json        扩展包清单
```

## 硬规则

- **不自己算钱、不自己写数据**：走 `lib/pure/plugin-bridge.mjs#caps()` 调主插件。
- 插件不在时才有回落实现（本地副本），回落不是为了跑得更好，只是防崩。
- 扩展包 outlets（抽奖等）**不能自己加积分**：调用方用 `payThenRun`，不然双倍扣。
- 命令/卡片对外行为不变；改行为要写进 CHANGELOG 并说明。
- 数据路径必须走 `lib/data-paths.mjs`，改注册表后立即生效。

## 命令

```bash
node --check <file>      # 语法
sh scripts/check.sh      # 自检（如果仓库里有）
```

## 不要做

- 不要在扩展包里复制主插件的算法（重复实现审计会抓）。
- 不要把用户 openid 写进日志或卡片。
- 不要直接写 `_registry.json`（改路径请用面板/主插件）。
