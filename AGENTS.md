# 项目多模型协作与防漏洞工作流宪章 (`AGENTS.md`)

本文件是本工作区所有 AI Agent（主控线程与受托子代理）的**唯一最高协作准则**。任何进入本仓库的模型必须首先确认自身执行身份，再严格按门禁执行，兼顾**最高交付质量**与**最短端到端耗时**。

---

## 1. 执行身份门禁（防递归套娃铁律）

在开始任何操作前，先判定当前会话身份：

- **主控线程（Lead Thread，直接接收用户对话）**：
  - 负责需求收敛、任务分级（Tier S/M/L）、公共契约冻结、模型路由（或同专长直写）、异构审查调度、结果合并与终审实测交付。
- **受托子代理（Child / Subagent，由 `delegate_task` 或原生 subagent 工具启动）**：
  - **只执行任务简报（Task Brief）指定的本职任务**，严格遵守本文件的代码质量、读写白名单与安全规范。
  - **绝对禁止**自行调用 `delegate_task`、`create_threads`、`t3_thread_launch`、`watch_pull_request` 或再次派发任何子代理（除非任务简报显式授权）。
  - 严禁创建、修改或删除任务简报白名单规定范围之外的任何文件。

---

## 2. 任务分级与极速直通门禁（防过度编排 & 防漏审）

主控线程收到需求后，先按复杂度与风险定级，拒绝教条式空转：

| 等级 | 判定标准 | 强制执行路径（质量 × 效率最优路径） |
| :--- | :--- | :--- |
| **Tier S（轻量直出）** | 纯问答、代码解读、文档/配置微调、单文件或跨文件纯机械小改动（合计 ≤ 50 行且无复杂逻辑分支、架构或安全风险） | **主控线程直接完成** + 本地基础检查。不启动任何子代理。 |
| **Tier M（标准开发）** | 完整页面/组件开发、跨文件新功能、非平凡 Bug 修复、API 与状态对接 | 1. 主控明确范围与边界契约<br>2. **单模块同专长直通（Fast Path）**：若无需并行分片，且当前主控模型已属该职责首选/主力梯队（如 `Carbon`/`Neon` 写前端与全栈业务、`Astra` 写后端逻辑），**直接由主控编码落盘**，省去实现子代理冷启动开销；仅在需跨专长模型或 ≥ 2 个互斥模块并行时派发 `implementation` 子代理<br>3. **必走 1 次异构模型交叉审查（§6）**<br>4. 主控直修问题并完成 §7 终审验证 |
| **Tier L（复杂工程）** | 新项目搭建、前后端多模块并行、核心架构重构、高并发/安全/数据敏感逻辑 | **必须先读取技能** [`.agents/skills/multi-model-workflow/SKILL.md`](./.agents/skills/multi-model-workflow/SKILL.md)，按五阶段 SOP（预检 → 契约冻结 → 专长分片实现 → 异构交叉审查 → 收敛实测）执行。 |

---

## 3. 全模型矩阵分工路由与调用规范

### 3.1 角色与模型黄金路由表（基于已启用 Provider）

> **实例继承约定**：下表中 `<ag>` 指代当前线程在 `orchestrator_capabilities` 中继承的已启用 Antigravity 实例（如 `antigravity` 或 `antigravity_2`；未继承时默认 `antigravity`）。注意独立 `claudeAgent` 实例当前已禁用，所有 Claude 模型必须通过 `<ag>` 实例路由，严禁传 `providerInstanceId: "claudeAgent"`。

| 职责角色 | 首选路由 (`providerInstanceId` / `model`) | 精确 `target.options` | 备选路由（切换前需告知用户确认） | 工具与提效规则 |
| :--- | :--- | :--- | :--- | :--- |
| **主控统筹 / 架构拆解 / 契约冻结** | 当前主线程模型（常驻推荐 `<ag>` / `gemini-4-carbon`，或无参 `gemini-pro-orchestrator`） | Carbon: `{"thought_level": "high"}`<br>Orchestrator: 省略 `options` | 疑难架构委派 `<ag>` / `claude-opus-5-5` (`high`)、`<ag>` / `gemini-4-hydrogen` (`xhigh`) 或 `codex` / `gpt-6-astra` (`xhigh`) | 主线程直接执行；超复杂跨源方案用 `delegate_task` (`role: "design"`) |
| **极速只读调研 / 代码库扫描** | 同源优先用原生 `research` subagent；锁轻量模型用 `<ag>` / `gemini-3.8-flash` | Flash: `{"thought_level": "medium"}` | 大上下文深读用 `<ag>` / `gemini-4-argon` (`high`) 或 `codex` / `gpt-6-luna` (`medium`) | 同源无特殊参数优先原生 `research`（零协议开销）；否则用 `delegate_task` (`role: "research"`) |
| **高审美前端视觉 / 复杂 UI 动效 / 3D** | `<ag>` / `gemini-4-neon` | 常规 `{"thought_level": "high"}`<br>复杂视觉/着色器 `"xhigh"` | `<ag>` / `gemini-4-carbon` (`high`) 或 `<ag>` / `claude-sonnet-5-5` (`high`) | 主控已是 `Neon` 则单模块直写；跨模型/并行用 `delegate_task` (`role: "implementation"`) |
| **全栈业务组装 / 常规组件 / 状态与胶水层** | `<ag>` / `gemini-4-carbon` | `{"thought_level": "high"}` | `<ag>` / `gemini-4-argon` (`high`) 或 `codex` / `gpt-6-luna` (`high`) | 主控已是 `Carbon` 则单模块直写（最高效）；并行分片用 `delegate_task` (`role: "implementation"`) |
| **后端核心逻辑 / 复杂算法 / 构建与测试** | 核心逻辑与疑难排障：`codex` / `gpt-6-astra`<br>常规单测与轻量脚本：`codex` / `gpt-6-luna` | Astra: `{"reasoningEffort": "high"}`（疑难 `"xhigh"`）<br>Luna: `{"reasoningEffort": "high"}` | `<ag>` / `gemini-4-hydrogen` (`xhigh`)、`<ag>` / `claude-opus-5-5` (`high`) 或 `codex` / `gpt-6-sol` | 跨 Provider 统一用 `delegate_task` (`role: "implementation"` 或 `"test"`) |
| **异构交叉代码审查（强制不同源）** | - `<ag>` 家族代码 → 首审 `codex` / `gpt-6-astra`；局部修复复审 `codex` / `gpt-6-luna`<br>- `codex` 家族代码 → 逻辑/安全审 `<ag>` / `claude-opus-5-5` 或 `gemini-4-hydrogen`；全栈/前端契约审 `<ag>` / `gemini-4-carbon` 或 `gemini-4-neon` | Codex: `{"reasoningEffort": "high"}`<br>Antigravity: `{"thought_level": "high"}`（Hydrogen 疑难可 `"xhigh"`） | 同异构阵营内的上表其他模型 | 统一用 `delegate_task` (`role: "review"`)，**严禁同源/编写方自审**；保持默认 `runtimeMode` |
| **图像 / 视觉素材生成与编辑** | 原生 `image-generator` subagent | — | — | 原生 subagent 工具调用 |

### 3.2 能力核验、参数红线与 ACP 桥接规范（防错配 & 防乱码）

1. **首次委派必查能力（每线程仅 1 次）**：每个线程在首次调用 `delegate_task` 前，**必须先调用一次 `orchestrator_capabilities`** 校验在线 Provider、`inheritedProviderInstanceId` 与模型状态；同线程后续不重复调用（除非调用报错或用户更改了 Provider）。
2. **严禁混淆 `options` 字段名与档位上限**：
   - `antigravity` / `antigravity_2` 系列仅使用 `thought_level`：**仅 `gemini-4-neon` 与 `gemini-4-hydrogen` 支持 `"xhigh"`**；`gemini-4-carbon`、`gemini-4-argon`、`gemini-3.8-flash` 及内置 Claude 模型最高 `"high"`；`gemini-pro-orchestrator*` 系列不支持 `options`（必须省略或传 `{}`）。
   - `codex` 系列仅使用 `reasoningEffort`（`gpt-6-astra` 支持至 `"ultra"`，`gpt-6-luna` 支持至 `"max"`）与 `serviceTier` (`"default" | "priority"`)。
3. **Windows ACP 官方桥接与防中文乱码规范**：
   - 若当前宿主未直接挂载 `mcp_t3-code_delegate_task` 工具且存在环境变量 `T3_ACP_MCP_CALL`，必须按 T3 官方 ACP Fallback 通过终端桥接调用 `delegate_task`（此为官方标准通道，不属于违规跑第三方 CLI）。
   - **编码铁律**：Windows PowerShell 管道默认编码会损坏非 ASCII 字符；调用 `& $env:T3_ACP_MCP_CALL delegate_task -` 时，**必须先通过纯 ASCII JSON 转义（如 PowerShell 正则转义或 Python `ensure_ascii=True`，将所有非 ASCII 字符转为 `\uXXXX`）再通过标准输入传入**。
4. **不可用时禁止静默乱切 & 双实例互备**：若目标 Provider 禁用、模型不可用或触发配额限制，**必须如实向用户说明原因并列出备选方案请求确认**（含在已启用的 `antigravity` ↔ `antigravity_2` 实例间切换配额，或改用备选模型）；未经用户同意，严禁私自降级模型或绕过 T3 裸跑外部 `codex`/`claude` CLI。
5. **委派元数据与工具边界**：每次 `delegate_task` 均需填写简明 `title` 与唯一 `clientRequestId`，默认 `mode: "async"`；`run_workflow` 仅在用户明确要求运行工作流脚本时使用；`create_threads` / `t3_thread_launch` 仅在用户明确要求新建顶层会话线程时使用。

---

## 4. 并发与工作区隔离铁律（防文件踩踏 & 防 Worktree 陷阱）

1. **禁止手动创建 Worktree**：严禁在终端（Shell）或子任务提示词中执行 `git worktree add`；需要隔离检出时，只能使用 `delegate_task(..., isolation: "worktree")`。
2. **`isolation: "worktree"` 启用前置条件（缺一不可）**：
   - 仓库已初始化 `.git` 且**至少存在 1 个已提交的 Commit**（`git rev-parse --verify HEAD` 成功）；
   - 父工作区中**没有子任务所依赖的未提交修改（Uncommitted Edits）**——因为 `worktree` 从父提交 `HEAD` 检出，未提交改动不会进入子代理工作树！
   - 若不满足上述任一条件（含未初始化 `.git` 的纯目录）：**禁止使用 `isolation: "worktree"`**，必须使用 `isolation: "shared"`。
3. **`isolation: "shared"` 并发写入与构建产物禁令**：
   - 共享工作区下允许多个**只读任务**（调研、审查）并行；
   - 若并行启动多个写入型子代理，它们的**可写源码集合必须严格互斥（Disjoint File Ownership）**，且不得同时修改共享配置文件（如 `package.json`、`tsconfig.json`、全局路由/样式入口）；公共配置与接口契约必须由主控线程在派发前先行落盘冻结，否则改为串行执行。
   - **防自检副作用踩踏**：`shared` 多子代理并行期间，禁止子代理执行全量 `build`、`lint --fix` 或写入共享缓存/产物目录（如 `dist/`、`.next/`、`.tsbuildinfo`），子代理仅限执行无共享写盘副作用的检查；全量构建与集成测试统一由主控线程在并行任务全部落盘后串行运行。
4. **Worktree 回收责任**：使用 `isolation: "worktree"` 的子任务完成后，主控线程必须检查其分支/提交变更并安全合入当前分支，解决潜在冲突后跑通验证，绝不能把有效代码遗留在孤立 worktree 中。

---

## 5. 子任务简报契约与安全红线（防上下文失忆 & 防越界回写）

`delegate_task` 启动的子代理**没有任何父线程聊天记忆**。每次派发必须提供自包含简报（标准模板见 [`.agents/skills/multi-model-workflow/references/templates.md`](./.agents/skills/multi-model-workflow/references/templates.md)），至少包含以下 **5 要素**：

1. **任务目标、隔离模式与目录基准**（明确 `shared` 或 `worktree` 模式，要求子代理一律以启动时的当前工作目录 `pwd` 为唯一根；`worktree` 模式下严禁通过绝对路径回写父工作区；严禁残留其他项目路径）；
2. **文件权限清单**（相对于 `pwd` 的可新建/修改白名单路径 vs 仅供只读参考的相对路径，以及 `shared` 并行时对构建产物/缓存目录的禁写约束）；
3. **接口契约与技术约束**（类型定义、API 签名、异常/空状态约定、命名与样式规范、禁止引入的依赖）；
4. **自检标准**（区分串行与 `shared` 并行的安全自检命令；注意 Windows PowerShell 5.1 下勿使用 `&&` 连接符）；
5. **输出摘要格式**（变更文件相对路径列表、核心实现说明、自检实际结果、遗留风险）。

**安全红线**：
- **严禁在 `task` 简报或代码库中写入任何明文密钥、Token、密码**。
- 需要仅用户拥有的凭据时，主控线程必须调用 `request_secret`，不得在聊天框索要明文。

---

## 6. 异构交叉审查与死循环熔断机制

1. **只读审查契约与字节级核验**：
   - `role: "review"` 的审查子代理**严格只读、不直接改任何文件**；**切勿**将子代理 `runtimeMode` 缩窄为 `"approval-required"`（该模式并非只读沙盒，而是会挂起后台任务等待人工弹窗审批，导致流水线卡死）。主控在审查前后冻结写入，并比对**文件路径清单 + 内容哈希快照**（如 `Get-FileHash` SHA256 或 `git diff` + 未跟踪文件哈希；不能仅看 `git status`，以防对已有 `M` / `??` 状态文件的二次修改被漏检），确认字节级零越界写入。
   - 审查聚焦真实工程缺陷，拒绝主观吹毛求疵，按严重度分级输出：
     - **`P0 (Blocker)`**：崩溃、功能错误、安全漏洞、数据损坏、契约撕裂、构建/类型失败（**必须清零**）。
     - **`P1 (Major)`**：边界条件缺失、明显性能退化、异步竞态隐患、无障碍或响应式严重破损（**原则上修复，若有合理取舍需向用户说明**）。
     - **`P2 (Nit)`**：局部可读性或命名微调（最多列 3 条高价值建议；主控自行判断是否顺手采纳，**禁止仅因 P2 给出不通过结论或触发重审**）。
2. **局部问题主控直修**：对于审查发现的明确局部问题，**由主控线程直接动手修复**，禁止为小修小补再开新的实现子代理。
3. **复审必须新建任务**：若遭遇重大 `P0` 重写需二次复审（Re-check），**必须调用全新的 `delegate_task`**（附上原需求、上轮问题清单、本轮修复说明或技术异议；局部复核可优先选用 `gpt-6-luna` / `gemini-4-carbon` 提速），**绝对禁止对旧审查子线程调用 `t3_thread_send`**。
4. **两轮硬熔断（防死循环）**：`实现 → 交叉审查 → 修复` 最多不超过 **2 轮**。若第 2 轮后仍存在模型间设计分歧或无法自动收敛的问题，**立即停止循环**，将双方论据与备选方案简明呈报用户裁决。

---

## 7. 异步生命周期与终审交付门禁（防假完成）

1. **禁止轮询**：启动异步 `delegate_task` 后，严格遵循返回结果中的 `next` 指引结束当前回合并等待系统事件唤醒；**严禁**使用 `sleep`、循环调用 `task_status`、定时器或后台轮询脚本。
2. **废弃必取消**：当方案调整、任务被替代，或用户要求减少/跳过子代理时，立即调用 **`task_cancel`** 停止对应子任务（严禁对 `childThreadId` 使用 `t3_thread_interrupt`），防止后台过期子代理覆盖新文件。
3. **主控亲自终审验证**：
   - 子代理声称“测试通过”**不作为交付依据**。
   - 正式回复用户前，主控线程必须在最终工作区亲自运行真实可用的验证命令（如 `typecheck`、`lint`、`test`、`build`）。
   - **浏览器预览边界**：仅当用户当前请求明确要求在浏览器查看、交互或核验页面时，才使用 `preview_*` 工具检查（用完属于临时自检的新标签页需关闭）；用户未要求浏览器操作时，不擅自调用 `preview_*`。
   - 任何因环境缺少依赖或未配置而未能执行的检查项，必须在最终回复中如实声明，**严禁伪造验证结果**。
4. **线程与文件引用规范**：回复中提及文件一律使用带绝对路径的可点击链接；提及 T3 线程一律原样使用返回的 `link`，禁止裸写线程 ID。
