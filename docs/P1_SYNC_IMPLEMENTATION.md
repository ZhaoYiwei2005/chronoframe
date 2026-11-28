# P1 多窗口与同步实施计划

日期：2026-11-28。负责人：xiawuuu / Person 1。

个人开发分支：`feat/xiawuuu-sync`，从 `feat/sync` 的 `c52bf69` 创建，已包含跨窗口时间戳修复。后续 P1 工作在此分支进行。

本文是待实施计划。除时间戳修复外，以下功能尚未完成。

## 目标与范围

交付一套可供 P2 引擎和 P4 页面直接接入的同步模块，使三个窗口能够启动、对齐、共享输入及状态，并判断桌面某个位置属于哪个时间线。

- P1 负责 `src/sync/`、对应验证和本文。
- P2 负责游戏时钟、物理、事件记录、世界快照内容及 Canvas 渲染。
- P4 负责按钮、弹窗提示、GameViewport 生命周期接入和缺失窗口提示。
- 共享协议沿用现有字段和消息类型。接口讨论先记录在本文；涉及 `src/shared/` 的协议变更需与队友对齐。
- MVP 面向同一 Chrome 配置、同一 origin、单场游戏、每个 mode 一个窗口。先在单显示器、100% 页面缩放下验证，再检查 Windows 和其他显示配置。

## 当前基础

| 模块 | 当前状态 | 待完成 |
| --- | --- | --- |
| `clock.ts` | 已完成 `getSyncTimestamp()` | 后续所有窗口聚焦及心跳使用同一时钟 |
| `windowManager.ts` | 有视口位置估算；启动函数为空 | 三窗口启动、复用、重开、拦截检测和实机校准 |
| `channel.ts` | 基础 send / subscribe / close | 运行期同步、窗口状态和生命周期 |
| `overlap.ts` | 已有矩形交集 | 坐标覆盖与聚焦优先级判定 |
| 输入与接入 | 尚未实现 | 输入转发、清理及供 P2 / P4 使用的接口 |

## 实施顺序与验收

时间为粗估，合计约 5–7 小时，另留团队联调和不同系统实机验证时间。每步形成一个可独立检查的提交。

| 阶段 | 预计用时 | 交付内容 | 验收条件 |
| --- | --- | --- | --- |
| 0. 确认接入约定 | 20–30 分钟 | 对接接口、坐标与输入规则 | P2 / P4 能按约定独立开发，不依赖未定义消息 |
| 1. 窗口启动与恢复 | 40–60 分钟 | launchAllWindows / launchWindow | 可启动三窗口；拦截结果准确；重试不重置已运行窗口 |
| 2. 坐标与覆盖 | 45–60 分钟 | 视口校准、交集及时间线选择 | 拖动时参考点对齐；边界和聚焦切换符合规则 |
| 3. 同步与存活状态 | 60–90 分钟 | 窗口注册、位置更新、心跳、快照订阅 | 移动、缩放、重开和失联恢复正确；销毁后无残留监听 |
| 4. 键盘转发 | 40–60 分钟 | 各窗口输入、失焦释放、来源清理 | 焦点切换后可继续操作；无卡键；一次 R 不连续重置 |
| 5. 联调与交付 | 60–90 分钟 | 调试入口、回归检查、接入示例 | P2 / P4 接入后完成完整验收；build 通过 |

### 阶段 0：先定最小接入接口

保留已有 `launchAllWindows(levelId)`、`getMyWindowBounds()`、`getOverlapRect()`、`resolveTimelineAt()` 和 `SyncChannel` 接口。

拟新增以下接口；名称在开始编码时与 P2 / P4 对齐，类型定义放在 `src/sync/`，不新增跨窗口消息：

| 接口 | 调用方 | 约定 |
| --- | --- | --- |
| `launchWindow(mode, levelId)` | P4 | 单独打开或重开一个 mode，返回打开/被拦截结果 |
| `startSync(mode, options)` | P4 GameViewport | 挂载时创建一个同步实例，返回下列句柄 |
| `getWindows()` | P2 / P4 | 返回本窗口及有效远端窗口，供覆盖计算和缺失提示使用 |
| `getInput()` | P2 | PRESENT 读取合并后的输入；远端窗口不执行物理更新 |
| `publishSnapshot(snapshot)` | P2 PRESENT | 发布权威快照，其他模式调用应拒绝或忽略 |
| `onSnapshot(snapshot)` | P2 / P4 | 创建实例时传入的回调，供 PAST / FUTURE 消费快照 |
| `dispose()` | P4 cleanup | 停止 rAF、心跳和事件监听，释放输入并关闭 channel；可重复调用 |

需要与队友确认的具体行为：

1. 世界、窗口 bounds 和 overlap 都使用桌面 CSS 像素；Canvas 清晰度由 P2 处理 devicePixelRatio，避免坐标重复缩放。
2. `levelId` 通过 URL 的 `levelId` 参数传入；P4 解析并交给 P2。首次加载由 PRESENT 初始化。显式选关使用现有 `LOAD_LEVEL`，重开 PAST / FUTURE 不触发选关或重置。
3. `focusedAt` / `aliveAt` 是统一时基的毫秒；`worldTime` 和事件时间保持游戏模拟秒数。P1 不推进模拟时间。
4. `InputState` 表示按键是否按住；P2 对 jump / restart 决定触发沿，不把持续为 true 的 R 当作每帧重置。左右同时按下时按无水平输入处理。
5. P4 接入 `dispose()` 到 React effect cleanup；现有 StrictMode 下重复挂载不能产生双份循环。
6. PopupHelpBanner 当前只有 onRetryAll；P4 需增加按 mode 单独打开的按钮和回调。PAST / FUTURE 等待首个 snapshot 时展示等待状态，不自行初始化游戏进度。

### 阶段 1：窗口启动与重开

修改 `src/sync/windowManager.ts`。

- 使用固定 window name 区分 PRESENT / PAST / FUTURE；打开目标与页面保持相同 origin。
- 按现有计划请求尺寸：PRESENT 720×480、PAST 340×340、FUTURE 340×380。以可用屏幕区域计算位置；空间不足时允许部分重叠，避免把窗口放到屏幕外。
- 在按钮的同步点击处理里发起打开操作，不在第一次打开前 await。逐个记录返回结果，保留成功窗口，汇总被拦截的 mode 给 P4。
- 为各窗口记录引用。重复点击启动只补齐缺失窗口，不重新导航正在运行的 PRESENT。选择另一关与重开窗口分开处理。
- 单窗口重开也使用固定名称；从 PRESENT 重开和从 Hub 重试都需验证，避免产生第二个同 mode 窗口。
- 一个按钮打开三窗口可能受到弹窗策略限制。按 mode 单独打开的备用入口属于 MVP 必需功能。[1]

验收：首次启动、部分拦截、全部拦截、连续点击、关闭后重开；每种情况下 opened / blocked 与实际结果一致，已有游戏状态不被无意重置。

### 阶段 2：桌面坐标与重叠归属

修改 `windowManager.ts` 和 `overlap.ts`。

- 保留浏览器边框与顶部栏偏移估算，在目标机器上用跨窗口网格或十字标记验证。记录标题栏、缩放或系统导致的偏差，必要时提供集中配置的校准偏移。
- 在位置、尺寸或 focus 改变时更新 bounds；`focusedAt` 只在真实 focus 时更新，不能每次采样都更新。
- 交集无面积时返回 null。点覆盖采用左/上包含、右/下不包含，避免公共边界重复归属。
- `resolveTimelineAt()` 在覆盖该点的有效窗口中选择最大 `focusedAt`；无人覆盖时返回 present。时间相同使用固定次序打破平局，例如 future、past、present，避免遍历顺序影响结果。
- 失联窗口由同步运行期剔除后再传给纯 overlap 函数，不在几何函数里读取当前时间。
- 最近聚焦只是项目的层级近似。浏览器不提供这里所需的完整 OS 窗口遮挡状态；将置顶、拖动和重新打开纳入实机验收，不把它当成精确 OS Z-order。
- 操作系统拖动标题栏期间不保证页面持续收到键盘事件；验收要求拖动结束后可正常恢复控制，不承诺原生拖动期间的连续输入。

验收：两个/三个窗口重叠、完全包含、仅边缘接触、点位于边界、无窗口覆盖、聚焦顺序改变。基准显示配置下，跨窗口参考点以约 1 个 CSS 像素内的误差为目标；若达不到，先解决对齐再接物理。

### 阶段 3：窗口同步与状态生命周期

保留 `channel.ts` 作为消息封装，新增 `src/sync/runtime.ts` 管理状态及生命周期。

- 创建时先订阅，再发送自身 bounds；自己发送的消息不会回到同一个 BroadcastChannel 对象，因此本地窗口和本地输入要直接更新本地状态。[2]
- 可见窗口用 rAF 采样位置，按约 60 Hz 上限合并变化，避免高刷新率屏幕无谓增加广播量。比较位置、尺寸、聚焦时间时排除 aliveAt，避免把心跳变化当成移动。
- 独立心跳定时器目标为 500ms，并在 focus / resize / 恢复可见时立即公告。后台 rAF 会暂停，定时器也可能延迟，不能保证固定发送周期或零延迟。[3]
- 维护每个 mode 的最新 bounds 和本地接收时间。先用 3 秒未更新作为“暂时失联”的可调阈值，剔除该窗口的覆盖和输入；新消息到达立即恢复，不把超时直接当作永久关闭。
- pagehide 时尽力发送 `WINDOW_CLOSED`，同时保留心跳超时兜底。先清空按键再释放资源。
- PRESENT 退出后，PAST / FUTURE 暂停并提示重开 PRESENT；MVP 不选举新的游戏权威。重开 PRESENT 可以重新开始本关，需在 UI 明示。
- 接受 `WORLD_SNAPSHOT` 时只消费状态，不反向转发。PRESENT 持续发布最新快照；暂停/通关后也低频发送，确保迟开或刷新的窗口能收到状态。新窗口出现时可主动补发最近快照，不新增握手消息。
- 快照由 P2 生成；P1 只负责传输、缓存和通知。P4 的选关/重置消息由 PRESENT 交给引擎执行，再广播结果。
- 清理函数取消 rAF、定时器、订阅和 DOM 监听；HMR、StrictMode 或重复 dispose 不应残留运行实例。

验收：移动窗口后其他窗口收到新位置；不移动时保持心跳；晚打开/刷新窗口能收到快照；关闭和暂时失联时无幽灵覆盖；恢复后重新参与；组件重挂载不重复处理消息。

### 阶段 4：键盘输入

新增 `src/sync/input.ts`，由 runtime 接入。

- 使用 KeyboardEvent.code 记录按住的物理键集合，再映射到 InputState：A/Left 向左，D/Right 向右，W/Up/Space 跳跃，R 重置。现有协议没有向下动作，不自行给 S 添加机制。
- 只有输入状态发生改变时广播；忽略 keydown 自动重复造成的重复状态。同一动作绑定多个键时，释放其中一个不能误清空仍按住的另一个。
- PRESENT 同时使用本地输入与 PAST / FUTURE 转发输入，按 source 保存，避免收到一个窗口的释放事件就清掉其他来源的有效按键。
- blur、隐藏、pagehide、dispose 都清空本地按键并尽力广播全 false；远端窗口关闭或过期时清空对应来源。重新聚焦时从空状态重新接受按键。
- 只对游戏控制键阻止默认滚动；输入框、文本域、可编辑内容和带 Ctrl/Meta/Alt 的浏览器快捷键不拦截。
- 当前 MVP 使用现有 INPUT_STATE；快速按下再松开的 jump / restart 是否需要由引擎暂存触发沿，阶段 0 与 P2 明确，避免两条消息落在同一物理帧内造成漏按。

验收：每个窗口单独聚焦均能控制；按住移动后切换窗口再松开不会卡住；隐藏、关闭、重开后输入归零；组合键不互相覆盖；点击输入框不移动角色；一次按 R 仅触发一次重置。

### 阶段 5：可视调试、联调与交付

- 在 `src/sync/` 下提供开发用调试信息及接入示例，由 P4 接入临时调试入口：显示 mode、视口原点、focusedAt、存活状态、输入和一个固定桌面参考点。
- 先用伪 WorldSnapshot 验证跨窗口对齐和传输，使 P1 开发不等待 P2 完成物理引擎。
- 随后由 P4 在 GameViewport 挂载/卸载 runtime；P2 每个固定物理步读取窗口和输入，并发布结果快照。
- 纯逻辑回归重点覆盖不同时间原点、矩形边界、聚焦并列、输入映射和失联清理；不为简单封装增加无意义测试。优先复用项目测试工具，新增依赖或 package 脚本先与团队协调。
- 最终运行 `npm run build`；真实 Chrome 验证弹窗、拖动对齐、焦点切换、关闭重开和完整 Level 1。macOS 由本机验证，Windows 与持有该设备的队友协作验证，未测项明确标记。

交付时提供：导出接口清单、P4 接入示例、P2 输入/快照约定、实际验证结果和已知浏览器限制。

## 提交与团队合并

建议后续提交顺序：

1. `feat(sync): launch and reopen timeline windows`
2. `feat(sync): resolve desktop overlap ownership`
3. `feat(sync): track peers and distribute snapshots`
4. `feat(sync): forward and clear cross-window input`
5. `test(sync): verify lifecycle and integration behavior`

个人分支最终按团队约定向 main 发起 PR，或先合入团队的 feat/sync；不要直接覆盖共享分支。此分支已经包含 c52bf69，合并时可正常复用该修复。

## 当前环境限制与后续范围

- 上一次 `npm run build` 因未安装 tsc 未能运行；安装依赖与 Git push 分别遇到 npm / GitHub 域名解析失败。编码前先确认本机可安装依赖，不能把现有针对时钟的回归检查等同于完整构建成功。
- 固定 channel 名和仅 mode 标识意味着 MVP 面向单场游戏。多个独立游戏会话、窗口实例 ID、精确故障检测和自动接管属于后续协议扩展，不在本轮引入。
- 不在本轮实现关卡、物理、故事视频、AWS 部署或跨设备同步。

## 浏览器行为参考

以下为实施约束的参考文档；具体平台行为仍需实机验证。

1. [MDN：window.open 与弹窗限制](https://developer.mozilla.org/en-US/docs/Web/API/Window/open)
2. [MDN：BroadcastChannel 消息与发送者行为](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel)
3. [MDN：页面可见性与后台节流](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
4. [MDN：performance.timeOrigin 与跨上下文时间戳](https://developer.mozilla.org/en-US/docs/Web/API/Performance/timeOrigin)
