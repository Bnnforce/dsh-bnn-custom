# bnn-custom（扩展包）

> 让 QQ 里的群友发现「她」真的在听：积分、签到、抽签、猜拳、骰子、抽奖、结缘、黑话、小传、群史、日记、生活流、生日、去年今天。

这是 Bnn 机器人生态的**扩展包**，跑在 [dsh-qqbot](https://www.npmjs.com/package/@zaofan/dsh-qqbot) 里。
它是**QQ 适配层**：收消息、发卡片、跑命令；真正的数据和算法在主插件 [dsh-bnnbot](https://github.com/Bnnforce/dsh-bnnbot)。

## 它和主插件怎么分工

```
群里消息
   ↓
扩展包（本仓库）：识别命令 / 渲染卡片 / 调插件能力
   ↓  管理桥 bnnbot.admin.v1
主插件：数据、算法、权限、落盘
```

扩展包不自己算积分、不自己写数据 —— 都调主插件，避免两份实现。

## 安装（作为 DSH 插件）

```bash
dsh plugin add bnn-custom
```

它会在第一次加载时把自己铺到：

```
<工作区>/Bot/dshqqbot/extension-packs/bnn-custom/
```

## 包含什么

- `inbound/` 消息入口、`outbound/` 出站
- `commands/` 23 个 QQ 命令（签到/抽签/结缘/黑话/日记/状态…）
- `botplay/` 11 个卡片玩法
- `hooks/` 人格注入、生日祝福、roam 等
- `tools/` 12 个模型工具（群成员、群史、日记、黑话…）
- `lib/` 内部模块（路径、桥、工具安全）

详细清单见 [FEATURES.md](FEATURES.md)，新人安装见 [INSTALL.md](INSTALL.md)。

## 卸载

```bash
dsh plugin remove bnn-custom
```

再从 `<工作区>/Bot/dshqqbot/extension-packs/` 删掉目录。

## 许可

MIT。第三方见 [THIRD-PARTY.md](THIRD-PARTY.md)。
