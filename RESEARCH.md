# DeepSeek Harness：轨迹改造 + 数据看板 调研（理解稿）

> 2026-12-16｜只读调研。运行中的 DSH Desktop 版本 `0.3.0-rc.3`（`cordis_inspect` 的 Runtime.getVersion）。
> 本文没有安装/修改任何插件或 profile。文中的「已核实」来自已读源码、运行时 Slot/Service 接口和参考项目页面；
> 「建议 / 推断 / 待确认」会单独标出。

## 0. 一句话理解

你要的不是把 remote-multi-agent（RMA）整个搬进 DSH，而是**借它的两层查看方式，在 DSH 里用原生插件重做**：

1. **数据看板**：从侧栏进入、跨工作区、按时间范围看 DSH 自己产生的用量和工具活动；
2. **轨迹页**：把「逐条事件账本」变成 **总览 → 按轮下钻 → 节点详情** 的阅读路径。

两者都只服务 **DeepSeek Harness 自己的会话**。RMA 里的「不同 Agent / 路由 / 辅助任务 / 主辅 Token 占比」不进入这次范围；DSH 的
subagent / side 等辅助会话也没有出现在目标里。我理解你要的是：**一套少而准的 DSH 自用量看板 + 一套更好读的 DSH 轨迹**，不是再做一个
多 Agent 调度台。

---

## 1. 参考项目 RMA：数据看板在做什么

### 1.1 页面结构和行为

从左侧「数据看板」进入独立主页面，保留会话与草稿。默认「全部工作区 + 近 30 天」，顶部可切工作区、今天 / 近 7 天 / 近 30 天。

从上到下（[Dashboard.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/Dashboard.tsx#L12-L101)、[DashboardCharts.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/DashboardCharts.tsx#L24-L222)）：

| 区块 | 内容与交互 |
|---|---|
| 核心指标 | 活跃会话、对话轮次、总 Token（主会话 / 辅助占比，可悬停看样本覆盖）、工具调用、累计耗时 |
| 每日用量 + 活跃时段 | 每日柱状图可切 Token / 耗时（今天则按小时）；7×24 方格热力图看工具调用的时间分布；悬停/聚焦出精确值 |
| 耗时分布 + 项目分布 | 工具执行 / 等待确认 / 其余运行的环形图；按工作区的 Token / 轮次排行 |
| 三列排行 | Agent 用量（Token / 轮次 / 耗时切换）、技能加载、工具调用（「终端」可就地展开常用程序） |
| 辅助任务统计 | 五种辅助任务的实际模型、调用数、Token、平均耗时；表头可排序；可展开多模型明细 |

### 1.2 统计口径（要点）

- 统计以**轮次**为单位（用户发起的对话轮），由服务端聚合；默认范围是节点本地日历的近 30 天
  （[dashboard.ts](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/daemon/src/runtime/dashboard.ts#L436-L600)）。
- 「活跃会话」= 该范围内有计入轮次的去重会话数；「对话轮次」按主会话轮次；「累计耗时」只累计主会话已结束轮次。
- 缺失用 `—`，实测 0 才显示 0；Token 覆盖不足会显示「已计时 / 有效样本」，不是假装 0。
- 为性能和口径稳定：有 `dashboard_turns` 按轮增量汇总表、同步水位与口径版本号（版本升了会重建）。
- 主 / 辅 Token、Agent 排行、辅助任务等，是 RMA 多 Agent 架构的产物。

### 1.3 视觉逻辑

- 极简浅色、白底 + 浅灰分栏 + 1px 细线；字号 13 左右，数字用等宽字体等宽对齐。
- 重点不是卡片套卡片，而是**细线分隔的整块版面**：指标值黑色大字，次级说明灰字。
- 可切换的指标（`Token / 耗时`、`Token / 轮次 / 耗时`）放在每个区块标题右侧，不另开筛选区；悬停显示精确读数。
- 断点按容器宽度重排，窄屏不横向溢出（[dashboard.css](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/dashboard.css#L112-L172)）。

### 1.4 对 DSH 的启发

可借鉴的是**信息顺序**（总量 → 趋势 → 时间分布 → 结构 → 排行 → 明细）和**诚实的 Null 口径**。
不需要照搬：不同 Agent 排行、Agent 交接、路由/辅助任务表、主辅 Token 占比——这些在 DSH 单 Harness 的语境里没有意义。
DSH 这边更值得放的是 DSH 特有的：Token 四项构成（uncached input / output / cache read / cache write）、缓存命中、模型/模式分布。

---

## 2. 参考项目 RMA：轨迹页在做什么

### 2.1 结构化阅读路径

`TraceView` 把落库事件先归一化为「轮次根节点 + 过程节点」的统一节点模型（[trace.ts](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/lib/trace.ts#L1-L110)）：

- 每个节点有：类型、名称、状态、起止时间与耗时、输入、输出、指标、专有字段；
- 类型有轮次 / 工具调用 / 模型回复 / Agent 交接 / 系统提示 / 错误 / 产物；
- 状态有运行中 / 成功 / 失败 / 已中止 / 记录不全。

页面分三层（[TraceView.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/TraceView.tsx#L277-L458)）：

1. **顶部「会话总览」**：对话轮次、累计耗时（含已计时/总轮数）、Token（含有效样本及口径解释）、工具调用；下方是**按轮柱状图**，可切耗时 / Token，点柱选中该轮并定位到目录；有缺测、快照、失败/中止标记，不捏造耗时
   （[TraceOverview.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/TraceOverview.tsx#L51-L279)）。
2. **下方两栏**：左侧是「节点目录」——按轮次分组，根项是这一轮，子项是轮内的工具调用 / 模型回复 / 产物等；默认只展开最后一轮；
   右侧是选中节点的**详情**：标题+元信息（类型·时间·耗时·状态）、专有字段、输入/输出两段（JSON 树形 / 原文切换、复制）。
3. **交互**：选中末尾时跟随新事件；手动点旧节点后不抢焦点；点柱、点目录、键盘上下移动会同步定位；切换轮次自动折叠旧轮。

### 2.2 视觉逻辑

- 仍是细线为主的高密度排版，97% 的内容是文字与数据；
- 两栏用 `#E4E4E7` 细线 + 缩进表达层次，没有嵌套卡片阴影；
- 表单输入/输出用浅灰圆角代码区，节点骨牌式堆叠；
- 标题/说明 13px，二级说明 11–12px 灰字；数字用等宽字体；只有主操作和当前选中用蓝。

### 2.3 我对「可借鉴」的取舍

**借**：总览的四指标 + 分轮柱状图；轮次目录→节点详情的布局；节点统一模型和状态语义；缺数显示 `—` 不冒充 0；交互上的「跟随但不抢焦点」。
**不借**：Agent 交接/产物/不同 Agent 的指标；RMA 那条会把 AI 执行时间按「等待确认」等分布计时的特有口径，要按 DSH 可记录的事实重新定义。
**更要保留 DSH 的**：DSH 原生 Trajectory 的事件账本真实性——请求头、系统提示词、compaction、重试、子工具、原始 JSON、结果检查器的能力，不要为了像 RMA 就丢掉。

---

## 3. DeepSeek Harness 现状

### 3.1 原生 Trajectory 是「事件账本」，不是 RMA 式轮次视图

`ui-trajectory` 目前在对话视图槽位注册 id `trajectory`（order 10）：
[ui-trajectory/src/client/index.ts](/Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-trajectory/src/client/index.ts#L80-L114)。

- 顶部有 `TrajectoryToolbar`（折叠轮次/调用/子调用、搜索等）和 `TrajectoryTimeline`（记录的真实开始时间与耗时、TTFT、拖选/缩放/右键清除）；
- 下面是虚拟化的**事件记录表**，点击记录在右侧/展开的检查器查看 token、耗时、输入、输出、计时、图片、附件；记录按轮次与步骤标边界；
- 长历史从尾部开始，向上滚动分页加载；只渲染可见行；流式更新跟随尾部直到用户上滚；
- 已包含系统提示词变化、工具目录变化、compaction、嵌套 PTC 调用、重试、失败、图像等 **DSH 独特的高保真能力**（[README.zh.md](/Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-trajectory/README.zh.md)）。

**差距**：它目前没有 RMA 轨迹那种「四指标 + 分轮柱图」的总览，也不是左侧轮次目录 / 右侧节点详情的两栏结构；它更偏「看原始事件」而不是「按轮阅读」。

### 3.2 已有一个实验性「统计」视图，但不是看板

发行版里有 `@deepseek-ai/dsh-experimental-client-ui-stats`：它会在 Chat / Trajectory 旁加「统计」页签，按轮/按步展示上下文、TTFT、缓存命中、模型与工具用时等（单个会话内）。
**当前桌面 profile 没有启用它**：实时 Slot 查询中 `conversation.view` 只有 `chat`（order 0）和 `trajectory`（order 10）；它的 `stats` 视图是 order 40。
它说明 DSH 已有可读的逐轮指标语义，但不是跨会话、跨时间范围的数据看板。

### 3.3 创作者模式 / 插件：这就是官方给的自改路径

- DSH 的 `cordis` preset（Creator）的 persona 是「帮助用户定制 DeepSeek Harness 自身」；它拥有 `cordis_inspect`、`plugin_manager`、`dsh-doc` 等，即查运行时 API、装/改插件。普通 preset 也能装插件，Creator 只是这个组合（见 [cordis.patch.yml](/Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-web-app/presets/cordis.patch.yml#L1-L139)）。
- **插件是 bundle**：`package.json` 的 `dsh.bundle.patch` + `cordis.patch.yml`；浏览器 UI 再加 `dsh.client`、`./client` 入口和 `window.__ModuleLoader__.load(...)` 的 lazy factory；用 `plugin_manager install_bundle` 装入 profile，重启/热重载后生效。
- 不建议修改 app.asar 源码或 fork 整个 Web 应用：会被升级覆盖，且不走 Creator 的插件生命周期。只读查阅源码可以。

### 3.4 已核实的 UI 扩展点

| 落点 | 作用 | 事实 |
|---|---|---|
| `conversation.view`（list，session scope） | 对话视图页签（Chat / 轨迹 / 统计） | 注册字段 `id、order、label、priority`；**同 id 会替换已发货的 cell**；标准 props 已含 `useTrajectory`、`useConversation`、`useSession`、`useProjection` 等 |
| `main`（keyed，root scope） + `sidebar.panellist`（list，root） | 全局主页面 + 左侧入口 | 两者用同一个自己的 id；`ctx.layout.selectPanel(id)` 切换页；现有插件管理页和定时任务页就是这样挂的（[plugin-manager index.ts](/Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh-client-ui-plugin-manager/src/client/index.ts#L137-L193)） |
| `sidebar.footer.action` | 底部附加按钮 | 可选；看板主入口用 `sidebar.panellist` 更接近 RMA |
| Trajectory 内部 | 目前**没有**可挂载的 header/ledger 扩展 slot（只有 `conversation.trajectory.images` 等图片相关） | 想大幅改轨迹，只能替换整个 `conversation.view`，或者在旁边新增一个 view |

重要结论：**「改造轨迹」可行，而且不用改 DSH 安装包**：注册自己的 `conversation.view`，id 用 `trajectory` 并提高优先级以影子掉原视图，或换一个新 id 与官方 Views 并存。
前者完全接管页面；后者保留官方轨迹作「原始记录」退路。这个取舍需要你拍板。

### 3.5 数据来源与性能注意点

- Host 有正式查询面：`sessionController.list/projections/events`（也就是客户端的 `ctx.remote.session`），以及 Host 侧 `sessionQuery.listSessions/readSession/listEvents/observeSession`（没有直接暴露成 Remote）。
- 现成投影（单会话、全日志口径）：
  - `sessionStats`：turns、steps、llmMs、toolMs、ttftMs、decodeMs…（**被排除在列表 summary 之外**，要显式读）；
  - `tokenUsage`：uncachedInputTokens、outputTokens、cacheReadTokens、cacheWriteTokens（**可进 summary**）；
  - `turnOutline`：每轮提示词/回复预览与 seq（同样 summary-excluded）；
  - `title`、`sessionListMetadata` 等。
- 四个 Token 口径是相加的：`uncachedInput + output + cacheRead + cacheWrite`（样例实测：`inputTokens=8877、outputTokens=149、cacheReadTokens=11776 → totalTokens=20802`）。RMA 里 Codex「输入已含缓存」的特殊处理在 DSH 不适用。
- **没有现成的跨会话、按日期聚合的接口**；需要自己写 Host 侧聚合（只读），不要让浏览器把全部会话事件拉一遍。看板要按时间范围统计「每日用量 / 活跃时段热图 / 耗时构成」，而 `sessionStats/tokenUsage` 只有会话总量，没有逐日时间点，因此还需从会话事件里按轮/按工具调用时间归集。
- 规模已够大：本机 `~/.dsh/sessions` 约 311MB，471 个压缩日志文件（去重 467 个 session id），其中 345 个 `origin=main`、122 个 `origin=subagent`；最重的一个会话近 3000 个工具调用。
  因此直接全量扫每次看板不可行，必须做增量缓存（很像 RMA 的 `dashboard_turns` + 水位）。这正是 RMA 的这个「逻辑」最值得移植的地方。
- 需要专门跟进的边界：DSH 的 fork 有 `inheritedEventCount`（继承前缀）；`sessionStats`/`tokenUsage` 是对整个日志的投影，
  跨会话求和时若直接相加，可能把 fork 继承的历史、subagent 的回合算进去。**只统计主会话**并且验证继承前缀怎么处理之后才能定口径。

---

## 4. 我理解的落地范围（不是最终承诺）

### 数据看板（全局）

- 左侧栏新增入口「数据看板」（`main` 全页，不是会话内 tab）；默认全部工作区、近 30 天；可切工作区和今天/7 天/30 天。
- 顶行核心指标：活跃会话、对话轮次、总 Token（可悬停展开四项构成/缓存命中）、工具调用、累计耗时。
- 图与榜：每日/分时用量（Token / 耗时切换）、7×24 活跃时段热力图、耗时分布（LLM / 工具 / 其他，能明确的就分）、工作区分布、工具排行、技能加载排行。
- 不做：Agent 用量排行、辅助任务/路由表、主辅 Token 占比、多 Agent 视角。
- 数字口径：缺失显示 `—`，不是 0；`有效样本 / 总样本` 要能看到；只读、不写会话日志。

### 轨迹（会话内）

- 保留 DSH 的 `useTrajectory` 数据层和「高保真记录」能力，把外层改成 RMA 式「总览 → 轮次 → 节点详情」的阅读体验：
  - 顶部：轮次 / 累计耗时 / Token / 工具调用 + 可点的按轮柱状图；
  - 主区：左侧轮次目录（工具调用 / 模型回复 / 系统提示…），右侧为选中节点的详情（元信息、字段、输入、输出、复制）；
  - 缺测/失败/中止要有状态标记；不捏造耗时；不抢焦点。
- 两种可选做法：
  1. **完全替换 `trajectory` 视图**：页面按 RMA 样式重建（体验统一，但要重建原事件账本才有的搜索、虚拟化、原始结果检查等细节）；
  2. **新 id 增加一个「轨迹总览」视图**，保留官方「轨迹」：风险小、可分步验收；但用户要在两个标签间切换，跟「改造原轨迹」的直觉有差距。
  我倾向于先按 **1 的骨架** 做，但把原账本保留为可选页签/二级模式；是否这样取舍请你确认。

---

## 5. 待你确认的 4 个问题

1. **看板位置**：我按 RMA 的全局侧栏主页面理解（`main` + `sidebar.panellist`，跨工作区）。还是你想要会话内的一个「数据看板」页签（只统计当前会话）？
2. **统计范围**：默认只统计普通主会话（`origin` 非 subagent/side），不把 122 个子代理日志算进看板、也不做子代理明细——对吗？
3. **轨迹改动的深度**：要「完全替换原轨迹」还是「新增一个 RMA 风格视图，官方轨迹保留」？要不要保留系统提示词/请求头/compaction/原始 JSON 这些原生细节？
4. **看板模块**：是否就按第 4 节删掉 Agent 排行/辅助任务，换成 DSH 的 Token 构成、缓存命中、模型（或 preset）分布？有没有必看的指标我漏了？

## 6. 复核来源（只读）

- RMA：已运行本地 `127.0.0.1:3777` 的「数据看板」空态页（默认全部工作区 / 近 30 天），并读 [Dashboard.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/Dashboard.tsx)、[DashboardCharts.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/DashboardCharts.tsx)、[DashboardTasks.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/DashboardTasks.tsx)、[dashboard.css](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/dashboard.css)、[TraceView.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/TraceView.tsx)、[TraceOverview.tsx](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/components/TraceOverview.tsx)、[trace.ts](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/web/src/lib/trace.ts)、[dashboard.ts](/Users/wisewong/Documents/Developer/remote-multi-agent/packages/daemon/src/runtime/dashboard.ts)；截图 [03-trajectory.png](/Users/wisewong/Documents/Developer/remote-multi-agent/docs/screenshots/03-trajectory.png)。
- DSH：运行时 `cordis_inspect` 的 Client Slots 树（`conversation.view`、`main`、`sidebar.panellist` 等）、Host Service（`sessionController`、`sessionProjections`、`sessionQuery`）；安装包 0.3.0-rc.3 的 `dsh-client-ui-trajectory`、`dsh-experimental-client-ui-stats`、`dsh-web-app`、`dsh-token-meter`、`dsh-session-stats` 源码/README；[slots.md](/Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/docs/subsystems/slots.md#L64-L73)；[typert.md](/Applications/DeepSeek%20Harness.app/Contents/Resources/app.asar/dsh/node_modules/@deepseek-ai/dsh/docs/subsystems/typert.md)。
- DSH 本地数据：`~/.dsh/sessions` 的 session header 统计（只读 header，不抄正文）；当前 profile `~/.dsh/profiles/desktop` 的 bundle 列表和 patch（只读，确认没有启用 stats/inspector）。

## 7. 已确认的决策（2026-12-16）

1. 数据看板放在**左侧栏主页面**（全局，跨工作区）。
2. 看板统计**全部来源会话**（主会话、subagent、side 都包含）。
3. 轨迹改造用**切换开关**：保留官方 `trajectory` 视图，新增「轨迹洞察」页签；洞察页右上角的「原始轨迹 ↗」切回官方事件账本。
4. 看板模块：保留核心指标、用量趋势、活跃时段、耗时分布、工作区分布、模型 / 模式 / 技能 / 工具排行；不做 Agent 排行、辅助任务表、主辅 Token 占比。
