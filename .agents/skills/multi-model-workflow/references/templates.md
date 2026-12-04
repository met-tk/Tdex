# `delegate_task` 标准调用范式与无漏洞简报模板集

本文件提供：
1. **Windows + Antigravity 宿主下零乱码、零解析冲突调用 `delegate_task` 的标准姿势**；
2. 消除子代理「无父会话历史」导致理解偏差、Worktree 越界回写、并发构建踩踏与假完成的 **4 套标准化简报模板**。

> **安全与路径红线**：
> - 严禁在简报中粘贴任何明文 API Key、Token、密码或私有凭据。
> - 文件白名单一律使用**相对于子代理当前工作目录（`pwd`）的相对路径**，防止 `worktree` 隔离模式下子代理通过绝对路径误改父工作区。

---

## 0. 标准调用姿势与 Windows ACP 防乱码范式

1. **优先直接调用 MCP 工具**：若当前工具列表中存在 `mcp_t3-code_delegate_task`，直接按 JSON 参数调用。
2. **Windows ACP 官方桥接（当宿主未直接暴露 `delegate_task` 工具且存在 `$env:T3_ACP_MCP_CALL` 时）**：
   - Windows PowerShell 默认管道编码会破坏中文字符，必须将非 ASCII 字符统一转为 RFC 8259 标准 `\uXXXX` 纯 ASCII JSON。
   - **防解析器截断提醒**：若简报内含复杂代码块或可能出现行首 `'@`，推荐先将简报写入会话临时 UTF-8 文件（如 `scratch/brief.md`）再用 `[System.IO.File]::ReadAllText($briefFile, [System.Text.Encoding]::UTF8)` 读入，彻底免疫 PowerShell here-string 解析限制（调用完删除临时文件）；仅在确认简报正文不含行首 `'@` 时，才可直接使用单引号 `@' ... '@` 内联。

```powershell
# 推荐稳健写法：从 UTF-8 临时简报文件读取（彻底免疫引号、代码块与行首 '@ 冲突）
$taskText = [System.IO.File]::ReadAllText($briefFile, [System.Text.Encoding]::UTF8)

$payload = @{
  title           = "Review: 核心模块异构交叉审查"
  role            = "review"
  mode            = "async"
  isolation       = "shared"
  clientRequestId = "review-" + [guid]::NewGuid().ToString("N").Substring(0, 12)
  target          = @{
    providerInstanceId = "codex"
    model              = "gpt-6-astra"
    options            = @{ reasoningEffort = "high" }
  }
  task            = $taskText
}
$rawJson   = $payload | ConvertTo-Json -Depth 10 -Compress
$asciiJson = [regex]::Replace($rawJson, '[^\x00-\x7F]', { param($m) '\u{0:x4}' -f [int][char]$m.Value[0] })
$asciiJson | & $env:T3_ACP_MCP_CALL delegate_task -
```

> **参数与 Shell 速查防错提醒**：
> - `<ag>`（继承自 `inheritedProviderInstanceId`，如 `antigravity` 或 `antigravity_2`）：使用 `options = @{ thought_level = "high" }`（仅 `gemini-4-neon` 与 `gemini-4-hydrogen` 可用 `"xhigh"`；`gemini-pro-orchestrator*` 不传 `options`）。
> - `codex`：使用 `options = @{ reasoningEffort = "high" }`（`gpt-6-astra` 疑难可用 `"xhigh"`，轻量单测/快速复审可用 `gpt-6-luna`）。
> - **Windows PowerShell 5.1 语法兼容**：PowerShell 5.1 不支持 `&&` 连接符！连续命令请逐条校验 `$LASTEXITCODE`（如 `cmd1; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; cmd2`）。
> - 切勿在后台 `review` 任务上设置 `runtimeMode = "approval-required"`。

---

## 模板 1：后端核心逻辑 / 算法 / 测试工程实现（路由至 `codex` / `gpt-6-astra` 或轻量单测 `gpt-6-luna`）

```markdown
## 角色与身份约束
你是受托核心逻辑与测试实现子代理（Backend / Logic Child Agent）。请独立完成本简报指定任务，严禁调用 `delegate_task`、`create_threads`、`t3_thread_launch` 或再次派发任何子代理。

## 1. 任务目标、隔离模式与目录基准
- **隔离模式**：`[shared | worktree]`（请严格以你启动时的**当前工作目录 `pwd`** 作为唯一操作根目录；若为 `worktree` 模式，严禁通过绝对路径访问或修改父工作区）
- **并发状态**：`[单子代理串行 | 多子代理并行]`
- **技术栈与脚本约定**：`[填写项目名称、语言、框架、包管理器及脚本]`
- **本次任务目标**：`[清晰描述要实现的核心逻辑、输入输出行为、性能或并发要求]`

## 2. 文件读写边界（均相对于当前工作目录 `pwd`）
- **允许新建 / 修改的文件（白名单）**：
  - `[相对路径 1，如 src/services/foo.ts]`
  - `[相对路径 2，如 tests/foo.test.ts]`
- **只读参考文件（严禁修改）**：
  - `[已冻结的共享类型/Schema/契约相对路径]`
  - `[关联上下文模块相对路径]`
- **禁止触碰**：白名单以外的任何源码、配置（如 `package.json`、`tsconfig.json`）及其他模块目录；若处于 `shared` 多子代理并行状态，**严禁生成或改写共享构建产物与缓存目录**（如 `dist/`、`.next/`、`.tsbuildinfo`），严禁执行全局 `--fix` 格式化。

## 3. 接口契约与工程约束
- `[粘贴或指明必须严格对齐的接口签名 / 数据结构 / 错误返回契约]`
- **健壮性要求**：完整覆盖空输入、超时、非法参数与异常传播，严禁使用无意义的错误吞没或 `any` 类型逃逸，严禁引入未授权的第三方依赖。

## 4. 完成前自检命令
- **若为 `shared` 多子代理并行**：仅执行无共享构建副作用的检查（Windows PowerShell 5.1 下勿用 `&&`）：
  - `[如 npx tsc --noEmit --incremental false; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test <本模块测试文件>]`
- **若为 `worktree` 隔离或单子代理串行**：可执行完整检查：
  - `[如 pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm test]`

## 5. 返回摘要格式
请按以下结构简明返回：
1. **变更文件清单**（新建/修改的相对路径及各自职责）
2. **核心算法/逻辑与边界处理说明**
3. **自检命令实际运行输出与结论**
4. **需主控关注的集成事项或残余风险**（无则写“无”）
```

---

## 模板 2：前端视觉交互 / 全栈业务模块实现（高审美视觉路由至 `<ag>` / `gemini-4-neon`；常规组件与全栈胶水层路由至 `<ag>` / `gemini-4-carbon`）

```markdown
## 角色与身份约束
你是受托前端与全栈模块实现子代理（Frontend / Full-Stack Child Agent）。请独立完成本简报指定任务，严禁调用 `delegate_task` 或派发其他子代理；除非本简报明确要求，否则不要自行调用 `preview_*` 浏览器工具。

## 1. 业务目标、隔离模式与目录基准
- **隔离模式**：`[shared | worktree]`（请严格以你启动时的**当前工作目录 `pwd`** 作为唯一操作根目录；若为 `worktree` 模式，严禁通过绝对路径访问或修改父工作区）
- **并发状态**：`[单子代理串行 | 多子代理并行]`
- **模块 / 页面定位**：`[描述组件职责、目标受众气质与视觉调性；视觉页需克制高级，拒绝廉价通用 AI 卡片堆砌]`
- **核心交互与状态流转**：`[列出区块结构、正常/加载/空数据/异常四态表现及动效节奏]`

## 2. 文件读写边界（均相对于当前工作目录 `pwd`）
- **允许新建 / 修改的文件（白名单）**：
  - `[组件/页面/状态钩子/局部样式相对路径]`
- **只读参考文件（严禁修改）**：
  - `[已冻结的全局主题 Token / 路由契约 / API 类型定义相对路径]`
- **禁止触碰**：白名单以外的任何文件与全局配置；若处于 `shared` 多子代理并行状态，**严禁执行全量 `build`、`lint --fix` 或写入共享缓存/产物目录**（如 `dist/`、`.next/`、`.vite/`、`.tsbuildinfo`）。

## 3. 设计与工程规范
- 严格复用已有设计 Token / CSS 变量与共享类型契约，禁止私自硬编码孤立色值或篡改接口字段。
- 同步保障桌面端（Desktop）与移动端（Mobile `375px+`）响应式布局，无横向溢出或文字截断破损。
- 落实语义化 HTML、键盘焦点可达性（Focus Ring / ARIA）及 `prefers-reduced-motion` 动效降级。

## 4. 完成前自检命令
- **若为 `shared` 多子代理并行**（仅运行无共享产物写入的检查，PowerShell 5.1 下勿用 `&&`）：
  - `[如 npx tsc --noEmit --incremental false]`
- **若为 `worktree` 隔离或单子代理串行**：
  - `[如 pnpm typecheck; if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }; pnpm build]`

## 5. 返回摘要格式
1. **新建 / 修改文件清单（相对路径）**
2. **视觉层级、状态覆盖（加载/空/错）与响应式细节摘要**
3. **自检实际运行结果**
4. **需主控关注的联调事项**（无则写“无”）
```

---

## 模板 3：强制异构交叉代码审查（Cross-Model Review，严格只读契约）

```markdown
## 角色与身份约束
你是独立的异构代码审查专家（Read-Only Cross-Model Reviewer）。
- **绝对禁止修改、新建或删除工作区中的任何文件（包括缓存与临时文件）**；绝对禁止派发任何子代理。
- 你的职责是以挑剔、客观的资深工程师视角揪出真实缺陷、契约不一致与隐藏漏洞，同时拒绝把纯个人命名/风格偏好夸大为阻断项。

## 1. 原始需求与验收契约
- **审查根目录**：以当前工作目录（`pwd`）为准
- **需求与架构约束**：`[简述本次变更预期行为、核心契约与边界要求]`

## 2. 待审查范围
- **重点审查文件（相对路径）**：
  - `[相对路径列表]`
- 请直接只读检查目标文件（若仓库启用了 Git，可配合只读 `git diff` 核对上下文，切勿执行任何带写盘副作用的命令）。

## 3. 重点审查维度
1. **逻辑正确性与边界条件**：空值/极端输入、异步竞态、资源泄漏、错误吞没、状态撕裂、规则冲突或死锁隐患。
2. **契约与类型严密性**：各模块/文档间是否存在字段错配、参数越界或隐式类型不安全。
3. **安全性与红线合规**：XSS/注入、未校验外部输入、硬编码凭据、越权路径访问。
4. **前端可用性（若涉及 UI）**：小屏溢出、可访问性缺失、加载/错误态遗漏。

## 4. 强制输出格式（按严重度分级）
若某级别无问题，直接写“无”：
- **`P0 (Blocker - 必须清零)`**：会导致崩溃、功能/规则失效、契约冲突、构建失败或安全漏洞的硬伤。每条须注明：`[相对路径:行号]` + **问题根因** + **最小修复方案**。
- **`P1 (Major - 强烈建议修复)`**：重要边界遗漏、性能退化、竞态隐患或明显体验破损，同样注明 `[相对路径:行号]` + **根因** + **修复建议**。
- **`P2 (Nit - 可选微调)`**：最多列 3 条高价值可读性建议；严禁仅因 P2 给出不通过结论。
- **审查结论**：`APPROVE`（无 P0/P1）或 `CHANGES_REQUESTED`（存在 P0 或关键 P1）。
```

---

## 模板 4：修复后的针对性二次复审（Re-check，新建 `delegate_task`，局部复核优先用 `gpt-6-luna` / `gemini-4-carbon`）

> **铁律提醒**：每次复审必须发起**全新的 `delegate_task`**，绝对禁止对旧审查子线程调用 `t3_thread_send`。

```markdown
## 角色与身份约束
你是独立复审专家（Read-Only Re-check Reviewer）。严禁创建、修改或删除任何文件，严禁派发子代理。

## 1. 上一轮审查问题与本轮修复说明
- **审查根目录**：以当前工作目录（`pwd`）为准
- **上轮 P0/P1 闭环清单**：
  1. `[原问题 1 简述]` → **本轮处理**：`[说明修改位置与修复逻辑]`
  2. `[原问题 2 简述]` → **本轮处理 / 技术异议依据**：`[说明]`

## 2. 本轮核查范围
- **变更文件（相对路径）**：`[相对路径列表]`

## 3. 核查要求
1. 逐条验证上轮 P0/P1 是否已从根源解决（而非表面掩盖）。
2. 检查本次修改是否引入了新的 P0/P1 回归缺陷（Regression）。
3. 严禁针对未改动代码发散提出全新的主观风格意见（P2）。

## 4. 输出格式
- **上轮问题核验状态**：逐条标记 `RESOLVED` 或 `UNRESOLVED`（附具体文件行号与原因）。
- **新引入回归问题（仅限 P0/P1）**：无则写“无”。
- **最终结论**：`APPROVE` 或 `ESCALATE_TO_USER`（若第 2 轮仍存在重大方案分歧，简明列出核心争议点供用户拍板）。
```

---

## 附录：Worktree 隔离任务安全回收检查单（供主控线程使用）

当子任务以 `isolation: "worktree"` 运行并返回 `result_available` 后，主控线程依次执行：
1. 读取子任务返回的最终摘要、分支/Commit SHA 及变更文件清单。
2. 确认主工作区当前 `git status` 干净无冲突残留。
3. 将子任务提交安全合入当前集成分支（如 `git merge --no-ff <branch>` 或 `git cherry-pick <sha>`）。
4. 若发生合并冲突，对照 Phase 1 冻结的公共契约手工精确消解，严禁盲目使用 `--ours` / `--theirs` 丢弃有效逻辑。
5. 合入后立即在主工作区亲自跑通全量 `typecheck` / `lint` / `test` / `build` 完成集成验证。
