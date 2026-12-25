# Z-Avalonia-Deps

> **非官方自动构建仓库（Unofficial Runtime Dependency Builds）**  
> 本仓库仅用于定时同步并构建开源项目 [`zai-org/ZCode`](https://github.com/zai-org/ZCode)（Apache-2.0）的运行时依赖产物，**不包含任何桌面客户端本体**，也不代表官方发布渠道。

## 每次 Release 提供的依赖产物

每次检测到上游 `zai-org/ZCode` 发布新 Release Tag（如 `v4.0.0`）时，GitHub Actions 会在 `ubuntu-latest` 上从**未修改的上游源码 Tag** 自动交叉构建并发布以下资产：

| 资产文件 | 内容 | 适用场景 |
| --- | --- | --- |
| `zcode-agent-sea-win-x64-<tag>.zip` | `agent/zcode-agent.exe`（Node SEA 单文件）、`agent/provider/zcode-builtin.json`、`agent/THIRD-PARTY-NOTICES.md`、`LICENSE`、`NOTICE` | **离线开箱即用**：打进 Full 安装包，或客户端首次启动一键下载 |
| `zcode-agent-bundle-<tag>.zip` | `agent/zcode.cjs`（`--desktop-agent` 压缩构建，兼容 Node 22+/24+）、`agent/provider/zcode-builtin.json`、`agent/THIRD-PARTY-NOTICES.md`、`LICENSE`、`NOTICE` | **超轻量热更新（几 MB）**：复用本机 Node.js，或配合下方独立便携 Node 运行时使用 |
| `node-runtime-win-x64-<nodeVer>.zip` | 官方 `node.exe`（经 `SHASUMS256.txt` 校验）与 `NODE-LICENSE.txt` | **与 Bundle 解耦**：客户端只需下载一次 `node.exe`，后续升级 agent 仅需拉几 MB 的 `zcode.cjs` |
| `manifest.json` | 机器可读清单（上游 tag/commit、Node 版本、各资产 URL/大小/SHA256） | 供客户端首启下载器与打包脚本直接解析校验 |
| `SHA256SUMS.txt` | 所有压缩包与清单的 SHA256 校验值 | 手工或脚本校验 |

## `manifest.json` 结构示例

```json
{
  "schemaVersion": 1,
  "upstreamRepo": "zai-org/ZCode",
  "upstreamTag": "v4.0.0",
  "upstreamCommit": "a4b4445141eb7d3b3e99eada9292775383bfc44e",
  "nodeVersion": "v24.14.0",
  "builtAt": "2026-12-25T12:00:00.000Z",
  "artifacts": {
    "seaWinX64": {
      "filename": "zcode-agent-sea-win-x64-v4.0.0.zip",
      "size": 78000000,
      "sha256": "...",
      "url": "https://github.com/<owner>/<repo>/releases/download/v4.0.0/zcode-agent-sea-win-x64-v4.0.0.zip"
    },
    "bundle": {
      "filename": "zcode-agent-bundle-v4.0.0.zip",
      "size": 4500000,
      "sha256": "...",
      "url": "https://github.com/<owner>/<repo>/releases/download/v4.0.0/zcode-agent-bundle-v4.0.0.zip"
    },
    "nodeWinX64": {
      "filename": "node-runtime-win-x64-v24.14.0.zip",
      "size": 30000000,
      "sha256": "...",
      "url": "https://github.com/<owner>/<repo>/releases/download/v4.0.0/node-runtime-win-x64-v24.14.0.zip"
    }
  }
}
```

## 定时同步与手动触发

- **自动定时**：每天 UTC 02:00（北京时间 10:00）自动检查 `zai-org/ZCode` 最新 Release Tag；若本仓库已有同名 Release 则直接跳过（耗时 < 10 秒）。
- **手动触发**：在 GitHub Actions 页面选择 **Sync ZCode Runtime Dependencies** → `Run workflow`，可指定 `tag` 或勾选 `force` 强制重打。

## 开源许可与归属

- 本仓库脚本与文档遵循 [Apache License 2.0](LICENSE)，见 [NOTICE](NOTICE)。
- 上游 `zai-org/ZCode` 遵循 Apache License 2.0；每个 Release 压缩包均附带其 `LICENSE`、`NOTICE` 与 `THIRD-PARTY-NOTICES.md`。
- 独立便携运行时包中的 `node.exe` 来自官方 [nodejs.org](https://nodejs.org/)，遵循 MIT License。
