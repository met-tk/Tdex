---
name: multi-model-workflow
description: >-
  Standard operating procedure for Tier M and Tier L multi-model development
  workflows in T3 Code. Activate this skill when building multi-file features,
  scaffolding full-stack projects, coordinating frontend/UI and backend/logic
  modules in parallel, or executing cross-provider implementation and code review
  pipelines with Antigravity (Carbon/Neon/Hydrogen/Argon/Claude) and Codex (Astra/Luna).
---

# 多模型闭环开发工作流（SOP）

本技能是根目录 [`AGENTS.md`](../../../AGENTS.md) 在 **Tier M（标准开发）** 与 **Tier L（复杂工程）** 场景下的标准执行手册，目标是在实现**零冲突、零失忆、零漏审、零死循环**的同时，消除不必要的子代理串行空转，兼顾**最高交付质量**与**极致执行效率**。

标准调用方式与委派简报模板统一存放在 [`references/templates.md`](./references/templates.md)，派发 `delegate_task` 前请按需查阅。

---

## Phase 0：预检、定级与分流（Pre-flight & Fast-Path Gate）

在启动任何子代理之前，主控线程依次完成以下 5 项检查：

1. **需求完整性判定**：是否存在会实质改变技术架构、数据契约或核心视觉方向的未决分歧？若有，先向用户提一个简明问题澄清；若无，直接推进。
2. **单次能力与实例初始化**：若本线程尚未调用过 `orchestrator_capabilities`，调用 1 次以确认：
   - 当前继承的 Antigravity 实例 ID（`inheritedProviderInstanceId`，如 `antigravity` 或 `antigravity_2`，记为 `<ag>`）；
   - `<ag>` 与 `codex` 各目标模型可用状态（注意独立 `claudeAgent` 实例已禁用，Claude 模型一律走 `<ag>`）。
3. **Git 与隔离模式判定**：
   - 单条命令检查 `.git` 状态与 `HEAD` 提交（如 `git status --porcelain; git rev-parse --verify HEAD`）。
   - **仅当** `.git` 已初始化、`HEAD` 存在提交、父工作区无子任务依赖的未提交改动 **且** 确需独立分支隔离并行时，才可选用 `isolation: "worktree"`。
   - 未初始化 `.git` 或存在未提交依赖改动时，**一律强制使用 `isolation: "shared"`**，靠互不重叠的白名单保证并发安全。
4. **直通 vs 扇出效率评估**：
   - **单模块同专长直通（Fast Path）**：若任务无需并行拆分，且当前主控模型已属该任务首选梯队（如主控为 `gemini-4-carbon` 处理全栈组件/胶水层，或为 `gemini-4-neon` 处理前端视觉），**由主控直接完成编码实现**，省去实现子代理冷启动时间，写完直入 Phase 3 异构审查。
   - **多模块并行扇出（Parallel Fan-out）**：当存在 ≥ 2 个写入边界严格互斥的独立模块（如前端 UI 树 + 后端核心逻辑/单测），或必须借用异构专长模型（如 `codex` / `gpt-6-astra`）时，进入 Phase 1 冻结契约后并行派发。
5. **领域专项技能联动**：
   - 涉及前端视觉、版式、设计系统时，联动 `frontend-design` / `frontend-skill` / `impeccable` / `ui-taste` 技能，拒绝千篇一律的 AI 模板感；
   - 涉及 Three.js / WebGL / WebGPU 场景、材质或着色器时，按需联动对应 `threejs-*` 技能。

---

## Phase 1：调研与公共契约冻结（Contract Freeze）

> **核心防返工原则**：绝不让两个并行子代理各自发明数据结构、错误格式、路由或共享配置。

1. **极速只读调研（按需）**：对存量代码不熟悉时，同源优先派原生 `research` subagent（零跨协议开销），或委派 `<ag>` / `gemini-3.8-flash` (`thought_level: "medium"`) 快速扫描；超大上下文深度梳理可用 `<ag>` / `gemini-4-argon` (`thought_level: "high"`)。
2. **主控先行落盘“最小完备契约”并冻结**：在并行派发写入子任务前，由主控线程亲自创建或更新所有公共基础文件：
   - 依赖与全局工程配置（`package.json`、`tsconfig.json`、构建与样式配置、全局设计 Token / CSS 变量）；
   - 共享类型定义（如 `src/types/`）、数据 Schema、API 请求/响应签名，以及**统一的异常返回结构与加载/空数据/错误三态约定**；
   - 若满足条件并计划使用 `isolation: "worktree"`，冻结公共契约后必须先完成一次基准 Commit，确保各子 worktree 检出时包含最新契约。

---

## Phase 2：按专长精准分片实现（Specialized Implementation）

按 [`AGENTS.md`](../../../AGENTS.md) §3.1 黄金路由表派发任务，并使用 [`references/templates.md`](./references/templates.md) 中的标准调用范式与简报模板：

- **高审美视觉 / 复杂布局动效 / 着色器** → `<ag>` / `gemini-4-neon`（常规 `{"thought_level": "high"}`，疑难视觉用 `"xhigh"`）。
- **全栈业务组装 / 常规业务组件 / 状态管理与 API 对接** → `<ag>` / `gemini-4-carbon`（`{"thought_level": "high"}`）。
- **后端核心逻辑 / 复杂算法 / 构建工具链 / 高价值集成测试** → `codex` / `gpt-6-astra`（常规 `{"reasoningEffort": "high"}`，复杂并发/安全/算法排障升至 `"xhigh"`）。
- **常规单元测试补全 / 轻量转换脚本** → `codex` / `gpt-6-luna`（`{"reasoningEffort": "high"}`）。
- **调用与并发纪律**：
  - 若当前宿主未直接暴露 `mcp_t3-code_delegate_task`，严格使用 [`references/templates.md`](./references/templates.md) 顶部的 **`\uXXXX` 纯 ASCII 转义管道方式** 调用 `$env:T3_ACP_MCP_CALL delegate_task -`，防止 Windows 终端中文乱码。
  - 每次委派必填可读 `title` 与唯一 `clientRequestId`，默认 `mode: "async"`。
  - **路径与隔离边界**：所有文件白名单统一使用**相对于子代理当前工作目录（`pwd`）的相对路径**；`worktree` 模式下严禁在 Brief 中引导子代理读写父工作区绝对路径。
  - **`shared` 并发防构建踩踏**：`shared` 多任务并行时，不仅源码白名单必须严格互斥，且**禁止子代理运行会产生共享磁盘产物的命令**（如全量 `build`、增量 `.tsbuildinfo`、`lint --fix` 写共享缓存或 `dist/`/`.next/`）；并行子代理仅做内存态/单文件只读自检，全量构建与集成测试留到 Phase 4 由主控串行执行。
  - 启动异步任务后严格遵循 `next` 结束回合并等待系统唤醒，严禁轮询；中途调整拆分方案时，先 `task_cancel` 废弃任务再派新任务。

---

## Phase 3：强制异构交叉审查（Cross-Model Review）

所有 Tier M / Tier L 实现落盘后（若为 `worktree` 模式，先合入当前分支并通过基础编译），执行**强制异构只读审查**：

1. **选择异构审查者（严禁同源/自审）**：
   - `<ag>` 家族实现的模块 → 委派 `codex` / `gpt-6-astra` (`role: "review"`, `{"reasoningEffort": "high"}`)。
   - `codex` 家族实现的模块 → 逻辑与安全敏感模块委派 `<ag>` / `claude-opus-5-5` 或 `gemini-4-hydrogen` (`role: "review"`, `{"thought_level": "high"}`)；全栈契约与前端交互模块委派 `<ag>` / `gemini-4-carbon` 或 `gemini-4-neon` (`role: "review"`, `{"thought_level": "high"}`)。
   - 前后端异构并行交付 → 可针对两端变更**并行发起**各自的异构审查，进一步压缩总等待时间。
2. **审查契约与避坑**：
   - Brief 中明确原始需求、相对路径变更清单（或 `git diff` 范围）及高风险关注点，要求按 `P0 / P1 / P2` 分级输出，且**严格只读不改文件**。
   - **保持默认 `runtimeMode`**（严禁传 `"approval-required"`，避免后台审查因等待人工审批而挂起）。
   - **字节级零写入核验**：主控在审查前后冻结写入，并比对**文件路径清单 + 内容哈希快照**（如 `Get-FileHash -Algorithm SHA256` 或 `git diff` + 未跟踪文件哈希；切勿仅依赖 `git status`，因为已有 `M` 或 `??` 状态的文件再次被改写时 `git status` 输出不会变化）。

---

## Phase 4：高效收敛与终审实测（Convergence & Verification）

1. **分级评估与主控直修**：
   - `P0` 必须清零；合理的 `P1` 必须修复；误报（False Positive）需记录明确技术依据；纯主观 `P2` 由主控酌情顺手处理，不触发返工循环。
   - 局部或中小型修复一律由**主控线程直接动手修改**，仅在某模块需推倒重写时才新建 `delegate_task` 交回对应专长模型。
2. **按需轻量复审（总计 ≤ 2 轮硬熔断）**：
   - 仅当发生重大 `P0` 重构时，新建 `delegate_task` 发起针对性复审（局部修复复核优先用 `codex` / `gpt-6-luna` 或 `<ag>` / `gemini-4-carbon` 提速；**严禁使用 `t3_thread_send` 续聊旧审查线程**）。
   - 若第 2 轮后仍存在模型间重大分歧，立即触发熔断，汇总双方论据交由用户裁决。
3. **主控亲自终审验证（交付铁律）**：
   - 在最终工作区亲自执行项目的真实检查命令（如 `typecheck`、`lint`、`test`、`build`），确保全部零错误通过（若环境未安装依赖或无对应脚本，须在回复中如实声明）。
   - 检查工作区状态，确认无临时调试残留、无合并冲突标记（`<<<<<<<`）、无遗留未合入的 worktree 提交。
   - 向用户输出清晰简明的交付报告：核心改动与文件链接、参与协作与审查的模型线程 `link`、已闭环的审查发现，以及实测通过的验证命令。
