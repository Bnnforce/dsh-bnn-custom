# 安装教程

## 前提

1. 已装 DeepSeek Harness
2. 已装上游 `@zaofan/dsh-qqbot`（QQ 连接）
3. 已装主插件 `dsh-bnnbot`（数据与算法）

## 三个都装

```bash
dsh plugin add @zaofan/dsh-qqbot
dsh plugin add dsh-bnnbot
dsh plugin add bnn-custom
```

## 重启 DSH

日志出现下面这行即铺成功：

```
[bnn-custom] INFO 扩展包已铺到 <工作区>/Bot/dshqqbot/extension-packs/bnn-custom（复制 N，跳过 M，版本 2.x.x）
```

## 确认 qqbot 加载了扩展

```bash
ls <工作区>/Bot/dshqqbot/extension-packs/bnn-custom/
```

应有 `inbound` `commands` `botplay` `hooks` `tools` `lib`。

## 群里验证

1. 群里发 `/签到` → 应回复积分
2. 发 `/抽签` → 应回复签文
3. 面板 → 用户数据 → 应有积分/签到记录

## 常见问题

| 现象 | 原因 | 处理 |
|---|---|---|
| 没铺到 extension-packs | 工作区推导错 | 设 `QQBOT_DATA_ROOT` 或插件 config `qqbotDataRoot` |
| 命令不生效 | qqbot 没加载扩展 | 重启；确认 qqbot 扫描 extension-packs |
| 命令报「插件未启用」 | 主插件管理桥不在 | 启用 dsh-bnnbot 并重启 |
| 卡片发不出 | qqbot 权限/模板 | 查 qqbot 日志 |

## 卸载

```bash
dsh plugin remove bnn-custom
rm -rf <工作区>/Bot/dshqqbot/extension-packs/bnn-custom
```
