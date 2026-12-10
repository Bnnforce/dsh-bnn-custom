# 交付前审查（REVIEW）

| # | 检查项 | 状态 | 证据 |
|---|---|---|---|
| 1 | LICENSE 与声明一致，第三方已记录 | ✅ | MIT + THIRD-PARTY.md |
| 2 | 无真实个人数据/密钥 | ✅ | check-opensource 扫描 0 问题；仓库不含 profile 配置 |
| 3 | 无硬编码个人路径 | ✅ | 路径走 lib/data-paths.mjs 与注册表；installer 用 cwd/QTBOT_DATA_ROOT |
| 4 | 权限最小化 | ✅ | 命令按群白名单；工具安全门禁在 hooks |
| 5 | 隐私说明 | ✅ | PRIVACY.md |
| 6 | 调试开关关闭 | ✅ | 无 test 端点 |
| 7 | 测试数据隔离 | ✅ | 仓库不含测试数据；测试用临时目录 |
| 8 | 干净环境可验证 | ✅ | plugin/installer.mjs 可用临时目录验证幂等 |
| 9 | README 安装/使用/卸载/限制 | ✅ | 四节齐全 |
| 10 | CHANGELOG 当前版本 | ✅ | 2.47.0 |

## 已知限制

- 必须配好上游 `@zaofan/dsh-qqbot` 才生效
- 主插件不在时走本地回落实现（功能可能降级）
- 卡片外观依赖 qqbot 模板
- 部分工具（bili_watch、bing_search）依赖外部服务

## 复核

```bash
node --check plugin/installer.mjs
node -e "import('./plugin/installer.mjs').then(m=>console.log(m.install({qqbotDataRoot:'/tmp/x'})))"
```
