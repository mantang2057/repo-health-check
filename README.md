# Git 仓库接入体检

输入一个公开 GitHub 仓库链接，工具会自动下载并分析该仓库，输出：

- README、依赖清单、启动脚本的**完整度**
- Windows 专用脚本（`.bat` / `.cmd` / `.ps1` / `.vbs`）
- 硬编码路径（`C:\`、`/Users/`、绝对路径等）
- 密钥与敏感信息风险（`sk-`、`AKID`、`Bearer`、私钥、`.env` 入库等）
- **接入就绪度评分**（0–100）、四维得分、按高/中/低分组的**主要风险清单**（含文件与行号证据）
- AI 接入建议（未配置 AI 时自动使用规则模板降级）

## 快速开始

```bash
npm install
cp .env.example .env   # 可选：配置后启用真实 AI 建议与更高的 GitHub API 限额
npm run dev
```

浏览器打开 `http://localhost:3000`，输入例如 `https://github.com/octocat/Hello-World`，点击「开始体检」。

其他命令：

```bash
npm test           # 31 个单元用例：扫描规则 + 评分模型
npm run build      # 生产构建检查
npm run typecheck  # TypeScript 类型检查
```

## 检查项与评分模型

| 维度 | 满分 | 细则 |
| --- | --- | --- |
| 文档完整度 | 25 | README 存在 5 + 章节完整（安装/使用/示例/许可证）12 + 依赖清单存在且非空 8 |
| 可启动性 | 25 | 启动命令 10 + lock 文件 5 + Docker/CI 配置 5 + 依赖声明规范 5 |
| 跨平台兼容 | 20 | 无 Windows 专用脚本 10 + 无硬编码路径 10 |
| 安全 | 30 | 无密钥泄露 15 + `.env` 未入库 10 + `.gitignore` 完善 5 |

就绪度分级：≥80 高（可直接接入）、≥60 中、≥40 低、<40 不推荐。

为避免误报：文档文件（`.md` / `.mdx` / `.rst` / `.adoc`）只在**代码块内**判定密钥与路径；`sk-xxx`、`<token>`、`YOUR_KEY` 等占位符不计入泄露；密钥证据只保留前 4 后 4 位。

## 接口

| 接口 | 说明 |
| --- | --- |
| `GET /api/health` | 存活检查，返回 `{"status":"ok"}` |
| `GET /api/ready` | 就绪检查，环境变量非法时返回 503 |
| `POST /api/scan` | 请求体 `{"url":"https://github.com/owner/repo"}`，返回 Report JSON |

错误响应统一为 `{ "error": { "code": "...", "message": "...", "requestId": "..." } }`，不包含堆栈或内部细节。

## 更新跟踪设计（设计说明，当前版本未强制实现）

### 1. 怎么发现更新

扫描时为每份报告记录 `basedOnCommit`，取自 GitHub `/repos/{owner}/{repo}/commits/{branch}` 返回的 40 位 sha。用户点击「重新体检」或定时任务触发时，先请求同一接口取最新 sha，与报告中的 `basedOnCommit` 比较：

- sha 相同 → 仓库未变化，直接返回缓存报告；
- sha 不同 → 进入增量更新流程。

### 2. 怎么避免全量重算

sha 变化时，调用 GitHub Compare API `/repos/{owner}/{repo}/compare/{old}...{new}` 拿到变更文件列表（`files[].filename` 与 `status`）：

- 只对**新增或修改**的文件重新执行扫描规则；
- 未变更文件直接复用上一次报告中的 findings；
- 删除的文件其 findings 一并移除；
- 文档/依赖清单等**聚合类规则**（如 README 章节、lock 文件是否存在）依赖文件全集，需在合并后重新计算一次；
- 最后用合并后的 findings 重新评分，生成新报告并替换缓存。

这样增量扫描只处理 diff 涉及的文件，避免重复下载与全量规则匹配。

### 3. 报告如何标注所基于的 commit

报告 JSON 与页面均展示 `basedOnCommit`（页面显示前 7 位短 sha）和 `analyzedAt` 时间。缓存命中时保留原 `basedOnCommit`；增量更新完成后写入新 sha。若 sha 获取失败，标记为 `unknown` 并在界面明确提示该报告无法确认版本。

### 4. 失败或限流时怎么兜底

- 识别 HTTP 429，以及 403 且 `X-RateLimit-Remaining: 0` 的响应，抛出 `RateLimitedError`；
- 网络抖动与 5xx 采用指数退避重试，最多 3 次（间隔 1s / 2s / 4s）；
- 超过重试次数或触发限流时，返回**上一次缓存报告**，并在报告上标记 `stale: true`，页面显示「数据可能过期」提示；
- 本地 LRU 缓存最近 50 份报告，key 为 `owner/repo@branch`；
- 缓存未命中且请求失败时，返回规范化错误，不返回空报告。

## 安全与边界

- 仅允许 `github.com` 域名；解压前做路径穿越检查，禁止绝对路径与 `..` 段；
- 单文件 ≤ 1MB、总文件 ≤ 5000、仓库压缩包 ≤ 60MB，跳过 `node_modules`、`.git` 等目录与二进制文件；
- 临时目录位于系统临时目录，在 `finally` 中清理，异常情况下也不会残留；
- 密钥只来自环境变量；`.env` 已加入 `.gitignore`，仓库中只提交 `.env.example` 占位值；
- 发送给 AI 的只有脱敏后的评分摘要，不包含原始密钥或 `.env` 内容；模型输出会再经过一次脱敏。

## 目录结构

```
app/api/health|ready|scan   # HTTP 控制器
app/page.tsx                # 页面与交互
components/                 # 评分环、维度条、风险清单、AI 建议
lib/github.ts               # 仓库下载、解压、清理
lib/scanner/                # 扫描规则与引擎
lib/scoring.ts              # 评分、风险清单、报告组装
lib/ai.ts                   # AI 建议与规则降级
lib/config|errors|logger    # 配置校验、类型化错误、结构化日志
lib/__tests__/              # 31 个单元用例
VIBE_CODING_PROMPTS.md      # 开发过程使用的 Vibe Coding 提示词
AI_USAGE.md                 # AI 工具使用与纠错记录
```
