# Git 仓库接入体检 · Vibe Coding 提示词包

> 用途：按顺序把下面的提示词复制进你的 AI Coding 工具（Cursor / Claude Code / CodeBuddy / Windsurf 等），每条提示词都自包含「角色 + 上下文 + 任务 + 验收标准 + 验证方法」。
>
> 两套用法二选一：
> - **赶时间**：直接用第 1 节的「一条龙版」一口气生成，再用第 3 节验收清单逐项检查。
> - **要稳**：用第 2 节的 P0→P8 分阶段提示词，每轮验收通过再进下一轮（出问题好定位，也方便记录 AI_USAGE.md）。

---

## 0. 全局约定（所有提示词共用，写进每轮的「约束」里）

```
【技术栈】Next.js 14+ App Router + TypeScript + Tailwind CSS，单仓库全栈，npm run dev 可启动。
【工程规范】配置集中在 lib/config.ts 从环境变量读取并在启动时校验；类型化错误类 + 全局错误处理；
结构化 JSON 日志带 requestId；控制器只解析请求/格式化响应，业务逻辑放服务层，服务层不依赖
NextRequest/NextResponse；所有输入在边界校验；密钥只出现在 .env，.env 加入 .gitignore，
只提交 .env.example（占位值）。
【扫描边界】GitHub 公开仓库优先；下载 tarball 到 os.tmpdir() 解压后扫描，finally 清理；
单文件 ≤ 1MB、总文件 ≤ 5000、跳过 node_modules/.git/dist/build/vendor 和二进制文件；
解压做路径穿越检查（目标必须在临时目录内）。
【UI】浅色主题，中文界面。
```

---

## 1. 【一条龙版】单条提示词直接开干

```text
你是资深全栈工程师。请实现一个「Git 仓库接入体检」Web 工具，48 小时可交付，代码要能
npm install && npm run dev 直接跑起来。

技术栈：Next.js 14+ App Router + TypeScript + Tailwind CSS，单仓库全栈。

功能：
1. 首页输入公开 GitHub 仓库 URL（如 https://github.com/owner/repo），点击「开始体检」。
2. 后端流程：解析 URL → 调 GitHub API 下载 tarball → 解压到临时目录 → 规则扫描 →
   评分 → 生成报告 JSON → 清理临时目录。
3. 扫描规则：
   - README：存在性 + 章节完整度（安装/使用/示例/许可证）
   - 依赖清单：package.json / requirements.txt / go.mod / pom.xml / Cargo.toml /
     pyproject.toml 等存在且非空，是否有 lock 文件
   - 启动脚本：npm scripts start/dev、Makefile、Dockerfile、docker-compose.yml、start.sh
   - Windows 专用脚本：.bat / .cmd / .ps1 / .vbs 文件
   - 硬编码路径：C:\、D:\、/Users/、/home/xxx、\\server\share、/opt/ 等
   - 密钥风险：sk-、AKIA/AKID、Bearer token、-----BEGIN ... PRIVATE KEY-----、
     ghp_、AIza、.env 入库（排除 .env.example/.sample/.template）、.gitignore 是否忽略 .env
4. 评分模型（总分 100）：文档完整度 25 + 可启动性 25 + 跨平台兼容 20 + 安全 30。
   输出接入就绪度（≥80 高 / 60-79 中 / 40-59 低 / <40 不推荐）和按高/中/低分组的风险清单。
   每条风险要有文件证据（路径 + 行号 + 脱敏后的命中片段，密钥只显示前4后4位）。
5. 结果页：评分环形图 + 各维度进度条 + 风险清单卡片（可展开看证据）+ 重新体检按钮。
6. AI 加分项：把脱敏后的报告 JSON 发给 OpenAI 兼容接口生成「一句话结论 + 3 条接入建议 +
   迁移注意事项」；未配置 API key 时用规则模板降级，页面不能空白，不能阻塞主报告。
7. README.md 必须包含更新跟踪设计：① 用 GitHub commits API 记录报告基于的 commit sha；
   ② sha 相同返回缓存，sha 不同用 compare API 只重扫变更文件；③ 报告标注 basedOnCommit；
   ④ 限流/失败时返回缓存并标记「数据可能过期」，指数退避重试 3 次。
8. AI_USAGE.md：写明用了哪些 AI 工具、如何验证其输出（编译/build/curl/人工核对），
   至少 1 条「AI 答错但被我发现」的真实记录。

工程规范：配置从环境变量读取并启动时校验；类型化错误 + 全局错误处理器；
结构化 JSON 日志带 requestId；分层（controller/service/repository），服务层不依赖 HTTP 类型；
输入边界校验；密钥不硬编码；.env 不提交。

验收：npm run build 通过；npm run dev 后 curl /api/health 返回 OK；在浏览器输入一个真实
公开 GitHub 仓库能看到可视化报告；Grep 检查无硬编码 API 地址和真实密钥。
完成后告诉我启动命令和文件清单。
```

---

## 2. 【分阶段版】P0 → P8，每轮可验收

### P0 · 项目初始化与骨架

```text
角色：资深全栈工程师。
上下文：工作区为空，要从零实现「Git 仓库接入体检」工具。
任务：用 Next.js 14+ App Router + TypeScript + Tailwind CSS 初始化项目；建立目录结构
app/、app/api/、components/、lib/{config,errors,logger,github,scanner,scoring,ai}/、
lib/__tests__/；安装必要依赖（zod、tar 或 tar-stream、recharts 可选）；创建首页占位页和
.env.example（占位值，不含真实密钥）；创建 .gitignore（含 .env、node_modules、.next）。
验收：npm run dev 后首页可打开；npm run build 通过；.env.example 存在且 .gitignore 含 .env。
验证方法：实际运行 build，并确认没有真实密钥写入仓库。
```

### P1 · 基础设施层

```text
角色：资深全栈工程师。
上下文：P0 骨架已完成。
任务：实现 lib/config.ts（用 zod 校验所有环境变量，缺失必填项时启动即报错）、
lib/errors.ts（AppError 基类 + ValidationError/RepoFetchError/ScanError/AiError，带 code 和
statusCode）、lib/logger.ts（结构化 JSON 日志，自动生成/透传 requestId，禁止打印密钥）、
全局错误处理中间件（客户端只看到 {error:{code,message,requestId}}，不返回堆栈）、
GET /api/health 和 /api/ready。
验收：curl /api/health 返回 {"status":"ok"}；故意不设必填 env 时启动立即失败并给出清晰提示；
错误响应体不含 stack。
验证方法：curl 实测 + 故意触发一次错误看响应体。
```

### P2 · 仓库获取模块

```text
角色：资深全栈工程师。
上下文：P1 基础设施已就绪。
任务：实现 lib/github.ts：① parseRepoUrl(url) 校验并解析 GitHub 仓库 URL（只允许 github.com，
输出 owner/repo/branch）；② fetchRepoTarball(owner,repo,branch) 调
https://api.github.com/repos/{owner}/{repo}/tarball/{branch}，带 User-Agent 和超时；
③ extractToTemp(buffer) 解压到 os.tmpdir() 唯一子目录，做路径穿越检查、单文件 ≤1MB、
总文件 ≤5000、跳过二进制和 node_modules/.git；④ listFiles(root) 返回相对路径和大小；
⑤ cleanupTemp(root) 在 finally 中调用。导出一个可单独调用的函数
analyzeRepo(url) => {root, files, commitSha}（commitSha 从
/repos/{owner}/{repo}/commits/{branch} 获取）。
验收：写一个 Node 脚本对 https://github.com/octocat/Hello-World 调用 analyzeRepo，能拿到
>0 个文件和 40 位 commitSha；临时目录被清理；传入非 GitHub URL 会被拒绝。
验证方法：实际跑脚本，用 ls 确认临时目录已删除。
```

### P3 · 扫描规则引擎（核心）

```text
角色：资深全栈工程师。
上下文：P2 能拿到仓库文件列表和根目录。
任务：实现 lib/scanner/index.ts，对文本文件逐行扫描，输出 ScanFinding[]：
{ ruleId, category, severity: 'high'|'medium'|'low', file, line, evidence }。
类别与规则：
A 文档：README 存在性、章节关键词（install/setup、usage、example、license）；依赖清单文件
（package.json/requirements.txt/go.mod/pom.xml/Cargo.toml/pyproject.toml/Gemfile/composer.json）
存在且非空；lock 文件（package-lock.json/yarn.lock/pnpm-lock.yaml/go.sum/Cargo.lock/poetry.lock）。
B 可启动：package.json 的 scripts.start/dev、Makefile、Dockerfile、docker-compose.yml、start.sh。
C 跨平台：扩展名 .bat/.cmd/.ps1/.vbs 的文件；硬编码路径正则匹配 C:\、D:\、/Users/、
/home/非零用户、\\server\share、/opt/、/var/。
D 安全正则：sk-[A-Za-z0-9]{16,}、AKIA[0-9A-Z]{16}、AKID[A-Za-z0-9]{8,}、
Bearer\s+[A-Za-z0-9._-]{10,}、-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----、
ghp_[A-Za-z0-9]{36}、AIza[0-9A-Za-z_-]{35}；仓库内存在 .env* 文件（排除
.env.example/.sample/.template）；.gitignore 是否包含 .env 规则。
证据脱敏：密钥类命中只保留前4后4位，中间用 **** 替代；每条 finding 必须有行号。
验收：编写 lib/__tests__/scanner.test.ts，用内联 fixture 对每条规则至少 1 个正例 + 1 个负例
（共 12+ 用例），npm test 全绿；扫描真实仓库时不会把 README 里的 "Bearer token" 说明文字
误报为密钥泄露——若会误报，请加白名单（文档文件 .md 中仅在代码块内才判定）。
验证方法：跑测试 + 人工核对 1 个真实仓库的 finding 列表。
```

### P4 · 评分模型与风险清单

```text
角色：资深全栈工程师。
上下文：P3 已产出 ScanFinding[]。
任务：实现 lib/scoring.ts，按固定权重计算各维度得分：
文档完整度 25（README 存在 5 + 章节完整 12 + 依赖清单存在非空 8）
可启动性 25（启动命令 10 + lock 文件 5 + Docker/CI 配置 5 + 依赖声明规范 5）
跨平台兼容 20（无 Windows 专用脚本 10 + 无硬编码路径 10）
安全 30（无密钥泄露 15 + .env 未入库 10 + .gitignore 完善 5）
总分 = 四维之和；输出 readiness: high(≥80)/medium(≥60)/low(≥40)/blocked(<40)。
风险清单按 severity 降序分组、同 ruleId+file 去重合并，附证据。
Report 类型：{ repoUrl, basedOnCommit, analyzedAt, score, dimensions, risks, findings,
summary }。
验收：用 P3 的 fixture findings 计算，分数与预期一致；空 findings 得 100 分；全部命中的
边界情况不出现负分或 NaN。
验证方法：跑 scoring 单测，人工核对一处扣分来源。
```

### P5 · 前端可视化

```text
角色：资深全栈工程师。
上下文：P4 已能产出 Report JSON。
任务：实现 POST /api/scan（接收 url，调用 analyzeRepo→scanner→scoring，返回 Report）和前端：
首页 URL 输入框 + 示例仓库按钮 + 分阶段加载进度（下载/解压/扫描/评分/AI）；
结果页用 SVG 或 recharts 画评分环形图和四维度进度条；风险清单按高(红)/中(黄)/低(绿)
分组卡片，点击可展开证据（文件+行号+脱敏片段）；错误态显示友好文案和重试按钮；
API 地址用相对路径 /api/scan，不硬编码域名；浅色主题、中文、响应式。
验收：npm run build 通过；浏览器输入真实 GitHub 仓库能看到报告；断网时显示离线提示而非
空白页；Grep 确认无硬编码 URL。
验证方法：真实浏览器走一遍完整流程 + curl 测 /api/scan。
```

### P6 · AI 加分项

```text
角色：资深全栈工程师。
上下文：P5 报告页可用。
任务：实现 lib/ai.ts：调用 OpenAI 兼容接口（env: OPENAI_API_KEY / OPENAI_BASE_URL /
OPENAI_MODEL），输入是脱敏后的 Report 摘要 JSON，输出结构化 JSON：
{ oneLiner, suggestions: string[3], migrationNotes: string }。
要求：超时 15 秒、失败重试 1 次；未配置 key 时用基于规则的模板降级，不能报错也不能空白；
AI 部分失败不影响主报告展示；绝不把原始密钥或.env 内容发给外部模型；输出后再做一次
敏感信息正则过滤才展示。结果页增加「AI 接入建议」区块。
验收：无 key 时页面显示降级建议；有 key 时能显示模型建议；构造一段含 sk- 的内容确认
不会发给模型（可在 logger 中打印脱敏后的 payload 前缀做核对）。
验证方法：两种环境各跑一次，并检查日志无完整密钥。
```

### P7 · 更新跟踪设计 + README + AI_USAGE.md

```text
角色：资深全栈工程师。
上下文：核心功能已完成，需要补交付文档。
任务：编写 README.md，用「设计说明」形式（不强制实现）写清 4 点：
① 怎么发现更新：报告记录 basedOnCommit（来自 commits API 的 sha），用户重新体检或定时
   轮询时对比最新 sha；
② 怎么避免全量重算：sha 相同直接返回缓存报告；sha 不同用 compare API 拿变更文件列表，
   只重扫变更文件，未变更文件的 finding 复用；
③ 报告标注：报告头部展示 basedOnCommit（短 sha）和 analyzedAt 时间；
④ 失败/限流兜底：403 + X-RateLimit-Remaining=0 时返回上次缓存并标记「数据可能过期」，
   指数退避重试最多 3 次，本地 LRU 缓存最近 50 份报告。
再编写 AI_USAGE.md：列出使用的 AI 工具及用途、每条输出的验证方式（build/单测/curl/
人工核对）、至少 1 条「AI 答错但被我发现」的真实记录（写清楚 AI 错在哪、怎么发现、
怎么纠正——必须是你实际遇到过的，不要编造）。
验收：README 四点齐全且表述可执行；AI_USAGE.md 有真实纠错记录。
验证方法：自己按 README 的设计讲一遍流程，确认能自洽。
```

### P8 · 测试验证与交付

```text
角色：资深全栈工程师。
上下文：功能与文档已完成。
任务：按顺序验证：① npm run build 无错误；② npm test 全绿；③ 启动服务 curl /api/health
和 POST /api/scan（用一个真实公开 GitHub 仓库）；④ 浏览器走完整流程；
⑤ Grep 检查：无硬编码 API 域名、无真实密钥、无 console.log 打印敏感信息、.env 未被 git 跟踪；
⑥ git init && git add && git commit（提交前确认 .env 不在 staged 列表）。
输出交付总结：已实现功能与端点清单、启动命令、关键文件路径、遗留事项、GitHub 仓库地址。
验收：以上 6 项全部通过才叫完成。
验证方法：逐项打勾，任何一项失败就修复后重跑该项。
```

---

## 3. 公共验收清单（每轮结束都过一遍）

- [ ] `npm run build` 通过，`npm test` 全绿
- [ ] `curl /api/health` 返回 OK
- [ ] 用真实 GitHub 仓库跑通完整流程，报告有评分 + 风险清单 + 证据
- [ ] 扫描结果有行号和脱敏证据；密钥类风险不会把完整密钥写进报告或日志
- [ ] 无硬编码 URL、无真实密钥入代码库；`.env` 未被 git 跟踪
- [ ] 服务层不出现 `NextRequest` / `NextResponse`；错误响应无堆栈
- [ ] `README.md` 四点更新跟踪设计齐全；`AI_USAGE.md` 有真实纠错记录

---

## 4. 给使用者的提示：怎么验证 AI 输出、怎么抓到「AI 答错」

1. **别相信"我测试过了"这句话**：AI 说测试通过，你必须自己跑 `npm test` / `npm run build` / `curl`，看真实输出。
2. **规则要数用例**：扫描规则至少 12 条用例（每条规则一正一反）。AI 常犯的错是"写了正则但没测边界"，比如 `/Users/` 正则误伤文档、`sk-` 把占位示例当真密钥。
3. **最容易出错的 3 个点，重点盯**：
   - 解压路径穿越检查（AI 经常省略，这是安全问题）
   - 临时目录清理（AI 常写在 try 里而不是 finally，异常时泄漏）
   - `.env.example` 被误判为 `.env` 入库（AI 正则常写成 `.env*`）
4. **抓"AI 答错"的方法**：每轮把 AI 的输出和你自己的验证结果对照，不一致就立刻记进 `AI_USAGE.md`。真实记录示例结构：
   ```text
   - 工具/轮次：XXX / P3 扫描规则
   - AI 的输出：把 README.md 里写 "Bearer <token>" 的说明文字报成高危密钥泄露
   - 我怎么发现：用真实仓库 xx 跑扫描，看到 finding 指向文档行，人工核对是说明文字
   - 我怎么纠正：要求 AI 对 .md 文件只在代码块内判定密钥，并补了 2 条负例测试
   ```
5. **记录必须真实**：没有真实发生过的错误不要编；如果确实没遇到，就故意用边界用例（如 `.env.example`、文档中的 `sk-xxxx` 示例）去测，测出来的问题就是真实记录。

---

## 5. 提交前提醒

题目要求最终提交「GitHub 仓库地址」。确认：代码已 push、README 启动命令可用、`AI_USAGE.md` 已包含真实纠错记录；如有截图或提示词过程记录，可一并放进仓库（本文件即可直接作为「Vibe Coding 过程提示词」附件）。
