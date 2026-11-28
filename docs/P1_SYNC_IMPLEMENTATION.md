# P1 多窗口与同步实施计划

日期：2026-11-28。负责人：xiawuuu / Person 1。

个人开发分支：`feat/xiawuuu-sync`，从 `feat/sync` 的 `c52bf69` 创建，已包含跨窗口时间戳修复。后续 P1 工作在此分支进行。

本文保留实施规格；实际完成情况和验证边界见文末“执行记录”。

## 目标与范围

交付一套可供 P2 引擎和 P4 页面直接接入的同步模块，使三个窗口能够启动、对齐、共享输入及状态，并判断桌面某个位置属于哪个时间线。

- P1 仅修改 `src/sync/`、对应验证测试及本文，不改动 `src/shared/`、`src/engine/`、`src/levels/`、`src/components/`。
- P2 负责游戏时钟、物理、事件记录、世界快照内容及 Canvas 渲染。
- P4 负责按钮、弹窗提示、GameViewport 生命周期接入和缺失窗口提示。
- 共享协议严格沿用 `src/shared/protocol.ts` 与 `src/shared/types.ts` 现有字段和消息类型，不新增跨窗口消息。
- MVP 面向同一 Chrome 配置、同一 origin、单场游戏、每个 mode 一个窗口。先在单显示器、100% 页面缩放下验证，再检查 Windows 和其他显示配置。

## 当前基础与目标文件结构

| 模块 | 当前状态 | 待完成 |
| --- | --- | --- |
| `src/sync/clock.ts` | 已完成 `getSyncTimestamp()` | 后续所有窗口聚焦、心跳及接收超时使用同一时钟 |
| `src/sync/windowManager.ts` | 有视口位置估算；启动函数为空 | 三窗口启动、单窗重开、防误重载、拦截检测、安全边框钳制与校准偏移 |
| `src/sync/channel.ts` | 基础 `send` / `subscribe` / `close` | 保留原接口不变，供 `runtime.ts` 复用 |
| `src/sync/overlap.ts` | 已有矩形交集 `getOverlapRect` | 点覆盖与聚焦优先级判定 `resolveTimelineAt` |
| `src/sync/input.ts` | 待新建 | 键盘物理键采集、输入过滤、多来源合并与 1 帧边沿锁存 |
| `src/sync/runtime.ts` | 待新建 | `startSync()` 同步运行期：窗口注册、60Hz 节流、心跳、失联剔除、快照分发、控制消息 |
| `src/sync/debug.ts` | 待新建 | 只读调试状态快照 `SyncDebugState`，供 P4 临时调试浮层消费 |
| `src/sync/index.ts` | 待新建 | 统一聚合导出，保留所有已有符号完全向后兼容 |

## 实施顺序与验收

时间为粗估，合计约 5–7 小时，另留团队联调和不同系统实机验证时间。每步形成一个可独立检查的提交。

| 阶段 | 预计用时 | 交付内容 | 验收条件 |
| --- | --- | --- | --- |
| 0. 环境与接口锁定 | 20–30 分钟 | `npm install` + `npm run build` 基线；锁定 `src/sync/` 导出签名 | 基线构建通过；P2 / P4 可按确定签名独立接入 |
| 1. 窗口启动与恢复 | 40–60 分钟 | `launchAllWindows` / `launchWindow` / `buildWindowUrl` | 按 `present → past → future` 启动；拦截统计准确；重试不重置运行中窗口 |
| 2. 坐标与覆盖 | 45–60 分钟 | 安全边框估算、校准偏移、交集及时间线归属 | DevTools 停靠不炸坐标；拖动参考点对齐；边界与聚焦平局符合规则 |
| 3. 键盘输入 | 40–60 分钟 | `input.ts` 采集、过滤、多来源合并与 1 帧边沿锁存 | 焦点切换不断控；无卡键；左右同时按归零；快按 `jump`/`restart` 不漏帧 |
| 4. 同步与存活状态 | 60–90 分钟 | `runtime.ts` 位置广播、心跳、失联清理、快照与控制消息 | 拖拽终帧不丢；StrictMode 不误发 `WINDOW_CLOSED`；晚开窗口 1s 内收快照 |
| 5. 调试、验证与交付 | 60–90 分钟 | `debug.ts`、`index.ts`、自动化回归测试、实机验收与接入示例 | 单元测试与 `npm run build` 全部通过；Chrome 实机通过 Level 1 验收项 |

---

### 阶段 0：环境前置与锁定接口契约

#### 0.1 环境基线（编码前必须先完成）

- 在项目根目录运行 `npm install` 安装依赖（目前 `node_modules` 尚未安装）。
- 运行 `npm run build`（即 `tsc --noEmit && vite build`），确认 Phase 0 骨架零报错通过后再开始编码。

#### 0.2 完整对外接口清单

保留已有导出不变：`getSyncTimestamp()`、`launchAllWindows(levelId, options?)`、`LaunchResult`、`getMyWindowBounds(mode, focusedAt)`、`SyncChannel`、`getOverlapRect(a, b)`、`resolveTimelineAt(desktopX, desktopY, windows)`。

在 `src/sync/` 内新增并从 `src/sync/index.ts` 统一导出以下接口（类型全部留在 `src/sync/`，不修改 `src/shared/`）：

```ts
// windowManager.ts
export interface LaunchOptions {
  /** 已知在线的 mode（如来自 runtime.getWindows()），避免无句柄时误重载运行中的窗口 */
  activeModes?: Iterable<TimelineMode>;
  /** 为 true 时即使已存在也强制重新导航 */
  forceReload?: boolean;
}

export interface ViewportCalibration {
  offsetX: number;
  offsetY: number;
}

export function buildWindowUrl(mode: TimelineMode, levelId?: string): string;
export function launchWindow(mode: TimelineMode, levelId?: string, options?: LaunchOptions): boolean;
export function launchAllWindows(levelId: string, options?: LaunchOptions): LaunchResult;
export function setViewportCalibration(calibration: ViewportCalibration): void;
export function getViewportCalibration(): ViewportCalibration;

// runtime.ts
export interface SyncTransport {
  send(message: SyncMessage): void;
  subscribe(handler: (message: SyncMessage) => void): () => void;
  close(): void;
}

export interface StartSyncOptions {
  onSnapshot?: (snapshot: WorldSnapshot) => void;
  onLoadLevel?: (levelId: string) => void;
  onResetLevel?: () => void;
  /** 仅在在线窗口集合（上线/下线/失联）变化时低频触发，不在 60Hz 移动时触发 */
  onWindowsChange?: (windows: Partial<Record<TimelineMode, WindowBounds>>) => void;
  staleTimeoutMs?: number;      // 默认 3000
  heartbeatIntervalMs?: number; // 默认 500
  /** 可选传输注入，便于单测使用 mock channel */
  createTransport?: () => SyncTransport;
}

export interface SyncDebugState {
  mode: TimelineMode;
  myBounds: WindowBounds;
  windows: Partial<Record<TimelineMode, WindowBounds>>;
  missingModes: TimelineMode[];
  input: InputState;
  lastSnapshotAt: number | null;
}

export interface SyncHandle {
  getMyBounds(): WindowBounds;
  getWindows(): Partial<Record<TimelineMode, WindowBounds>>;
  getMissingModes(): TimelineMode[];
  /** PRESENT 读取合并后的输入（含 jump / restart 1 帧边沿锁存）；远端窗口不执行物理更新 */
  getInput(): InputState;
  /** PRESENT 发布权威快照并缓存；非 PRESENT 调用直接忽略 */
  publishSnapshot(snapshot: WorldSnapshot): void;
  sendLoadLevel(levelId: string): void;
  sendResetLevel(): void;
  getDebugState(): SyncDebugState;
  /** 停止 rAF、心跳和事件监听，清空本地按键并关闭 channel；幂等且不发 WINDOW_CLOSED */
  dispose(): void;
}

export function startSync(mode: TimelineMode, options?: StartSyncOptions): SyncHandle;
```

#### 0.3 与队友对齐的具体行为约定

1. **坐标基准**：世界、窗口 `bounds` 和 `overlap` 统一使用桌面 CSS 像素；Canvas 高分屏清晰度由 P2 处理 `devicePixelRatio`，避免坐标重复缩放。
2. **`worldAnchor` 策略（联调确认项）**：建议由 P2 将 `WorldSnapshot.worldAnchor` 实时绑定到 `PRESENT` 当前的 `(viewportX, viewportY)`（而非仅锁定开局坐标），避免玩家误拖 `PRESENT` 窗口时把关卡拖出视口；`PAST`/`FUTURE` 仍按桌面绝对像素对齐。
3. **URL 与关卡参数**：统一格式为 `/?mode=<past|present|future>&levelId=<levelId>`（如 `level-1`）。首次加载由 `PRESENT` 读取 `levelId` 初始化；显式选关通过现有 `LOAD_LEVEL` 消息触发；重开 `PAST` / `FUTURE` 不触发选关或重置。
4. **时钟职责**：`focusedAt` / `aliveAt` 统一为 `getSyncTimestamp()` 毫秒；`worldTime` 和 `WorldEvent.at` 保持游戏模拟秒数。P1 不推进模拟时间。
5. **输入语义**：`InputState` 表示当前帧动作状态；P1 在 `runtime.ts` 内完成“左右同时按下归一化为均 `false`”以及“`jump` / `restart` 1 帧边沿锁存（防止 `<16ms` 快按在两物理帧间漏按）”。P2 仍需对 `jump` / `restart` 做上升沿判定，不把持续为 `true` 的 `R` 当作每帧重置。
6. **React StrictMode 兼容**：`src/main.tsx` 开启了 `<StrictMode>`。P4 将 `handle.dispose()` 接入 `useEffect` cleanup；`dispose()` 必须幂等且**不发送 `WINDOW_CLOSED`**（避免开发模式双挂载误报窗口关闭）。
7. **P4 配套项**：`PopupHelpBanner` 需补充按 `mode` 单独打开的按钮和回调（调用 `launchWindow(mode, levelId, { activeModes })`）；`PAST` / `FUTURE` 收到首个 `WORLD_SNAPSHOT` 前展示等待状态，不自行初始化进度。

---

### 阶段 1：窗口启动与重开

修改 `src/sync/windowManager.ts`。

- **固定窗口名与尺寸**：
  - 窗口名：`present -> 'chronoframe-present'`、`past -> 'chronoframe-past'`、`future -> 'chronoframe-future'`。
  - 目标尺寸：`present: 720×480`、`past: 340×340`、`future: 340×380`。
  - 打开 URL 与当前页面保持相同 `origin + pathname`，通过 `buildWindowUrl(mode, levelId)` 生成。
- **屏幕安全排布 `computeWindowLayout(mode)`**：
  - 使用 `screen.availLeft ?? 0`、`screen.availTop ?? 0`、`screen.availWidth`、`screen.availHeight` 计算初始位置：`present` 居中、`past` 偏左、`future` 偏右。
  - 对 `left`/`top` 做边界 `clamp`，空间不足时允许轻微重叠，确保任何窗口都不会被放到屏幕外。
- **打开顺序与同步调用**：
  - `launchAllWindows` 严格按 **`['present', 'past', 'future']`** 顺序在点击回调内**同步**调用 `window.open`（禁止在调用前 `await`），确保 Chrome 拦截多弹窗时优先放行权威窗口 `present`。
  - 逐个记录返回结果，汇总 `{ opened, blocked }` 返回给 P4。
- **防误重载与跨上下文复用**：
  - 模块内维护 `windowRefs: Partial<Record<TimelineMode, Window>>`。
  - `launchWindow(mode, levelId, options)` 判定逻辑：
    1. 若 `!options?.forceReload` 且 `windowRefs[mode]` 存在且 `!windowRefs[mode].closed` → 直接调用 `windowRefs[mode].focus()`，返回 `true`（**不重新导航**）；
    2. 否则若 `!options?.forceReload` 且 `options?.activeModes` 包含 `mode` → 跳过 `window.open`，返回 `true`（避免 Hub 刷新或从 `PRESENT` 补开时，因本地无句柄而把正在运行的窗口重新导航重置）；
    3. 否则同步执行 `window.open(url, WINDOW_NAMES[mode], features)`，若返回 `null` 返回 `false`，成功则保存引用并返回 `true`。
- **单窗备用入口**：按 `mode` 单独打开属于 MVP 必需功能，以应对浏览器对单次点击多弹窗的策略限制。[1]

**验收**：首次启动、部分拦截（`present` 成功 + 其余拦截）、全部拦截、连续重复点击、传入 `activeModes` 时不重载运行中窗口、关闭单窗后重开；每种情况下 `opened` / `blocked` 与实际结果一致，已有游戏状态不被无意重置。

---

### 阶段 2：桌面坐标与重叠归属

修改 `src/sync/windowManager.ts` 和 `src/sync/overlap.ts`。

- **安全边框估算与可校准偏移**（`windowManager.ts`）：
  - 计算 `rawBorderX = (window.outerWidth - window.innerWidth) / 2`：仅当 `window.outerWidth - window.innerWidth` 处于合理边框区间 `[0, 32]` 时采用 `rawBorderX`，否则（例如开发时停靠了侧边 DevTools 或异常缩放）回退 `borderX = 0`，防止 `viewportX` / `titleBarH` 错乱几百像素。
  - `titleBarH = Math.max(0, window.outerHeight - window.innerHeight - borderX)`。
  - 最终坐标叠加集中配置的 `ViewportCalibration`（默认 `{ offsetX: 0, offsetY: 0 }`），通过 `setViewportCalibration` / `getViewportCalibration` 暴露，方便不同系统实机微调。
- **焦点时间戳初始化与更新**：
  - 初始化 `focusedAt` 时使用 `document.hasFocus() ? getSyncTimestamp() : 0`（防止首开已聚焦窗口因不再触发 `focus` 而变成 `0`，同时防止后台静默打开/刷新的窗口误抢 Z-order）。
  - 后续仅在真实 `window` `focus` 事件时更新 `focusedAt = getSyncTimestamp()`，不在普通 rAF 采样中修改。
- **纯几何判定**（`overlap.ts`）：
  - `getOverlapRect(a, b)`：交集无面积（`left >= right || top >= bottom`）时返回 `null`。
  - 新增纯函数 `isPointInWindow(x, y, bounds)`：采用左/上包含、右/下不包含（`x >= viewportX && x < viewportX + width && y >= viewportY && y < viewportY + height`），避免公共边界重复归属。
  - `resolveTimelineAt(desktopX, desktopY, windows)`：在覆盖该点的有效窗口中选择最大 `focusedAt`；无人覆盖时返回 `'present'`；`focusedAt` 相同时按固定优先级 **`future > past > present`** 打破平局，不受对象键顺序影响。
  - 失联窗口由 `runtime.ts` 剔除后再传给纯几何函数，不在 `overlap.ts` 内读取当前时间。
- **已知平台边界**：
  - 最近聚焦是浏览器内可得的 Z-order 近似；验收时不要将 `PAST`/`FUTURE` 完全盖死或最小化 `PRESENT`，避免 Chrome 对 `PRESENT` 触发后台遮挡节流。
  - 原生拖动系统标题栏期间浏览器不保证持续派发键盘事件；验收要求拖动结束后可立即恢复控制。

**验收**：双窗/三窗重叠、完全包含、仅贴边接触、点在四条边界上、无窗口覆盖、聚焦切换与 `focusedAt` 平局；基准显示配置下，跨窗口参考点对齐误差控制在约 1 个 CSS 像素内（并确认停靠 DevTools 不导致坐标爆炸；联调建议独立窗口打开 DevTools）。

---

### 阶段 3：键盘输入

新增 `src/sync/input.ts`，由 `runtime.ts` 接入。

- **纯函数映射与合并**：
  - 导出 `EMPTY_INPUT: Readonly<InputState>`（四项全 `false`）。
  - `codesToInputState(pressedCodes: ReadonlySet<string>): InputState`：使用 `KeyboardEvent.code` 映射物理键：`KeyA`/`ArrowLeft` → `left`、`KeyD`/`ArrowRight` → `right`、`KeyW`/`ArrowUp`/`Space` → `jump`、`KeyR` → `restart`（不为 `KeyS` 添加未定义动作）。同一动作绑定多个键时，松开其一不误清仍按住的另一键。
  - `mergeInputStates(sources: Iterable<InputState>): InputState`：按来源做逻辑 OR 合并，并对水平方向做互斥归一化（`rawLeft && rawRight` 时输出 `left: false, right: false`）。
  - 导出 `isInputStateEqual(a, b): boolean`。
- **DOM 键盘采集器 `createKeyboardTracker(onChange)`**：
  - 监听 `window` 的 `keydown`、`keyup`、`blur` 和 `document` 的 `visibilitychange`。
  - 忽略 `event.isComposing`、带 `ctrlKey || metaKey || altKey` 的系统/浏览器快捷键（防止 `Cmd+R` / `Cmd+W` 误触游戏操作），以及事件目标位于 `INPUT`、`TEXTAREA`、`SELECT` 或 `isContentEditable` 元素内时的按键。
  - 仅对受控游戏按键调用 `event.preventDefault()` 阻止页面滚动。
  - 忽略 `event.repeat` 以及未引起 `InputState` 实质变化的状态，仅在状态变化时触发 `onChange`。
  - `blur`、`document.hidden`、显式 `clear()` 和 `dispose()` 时清空 `pressedCodes`；若清空前非空，则触发一次 `onChange(EMPTY_INPUT)`。
- **1 帧边沿锁存（在 `runtime.ts` 汇总侧实现）**：
  - 任意来源的 `jump` 或 `restart` 从 `false -> true` 跳变时，置位内部锁存标志 `latchedJump` / `latchedRestart`；
  - `PRESENT` 调用 `getInput()` 时返回 `{ left, right, jump: held.jump || latchedJump, restart: held.restart || latchedRestart }`，随后清零锁存标志，彻底避免 `<16ms` 快按在同一物理帧内 `down → up` 导致漏跳或漏重置。

**验收**：三窗各自聚焦均可控；按住方向键切焦点后再松开不卡键；失焦、隐藏、关闭、重开后输入归零；双键同动作松其一不中断；左右同时按归零；输入法/输入框/`Cmd+R` 不误触；极快点按 `Space`/`R` 稳定被单帧读到一次；一次按 `R` 不会连续触发重置。

---

### 阶段 4：窗口同步与状态生命周期

保留 `src/sync/channel.ts` 作为底层消息封装，新增 `src/sync/runtime.ts` 实现 `startSync(mode, options)`。

- **初始化顺序**：
  - 创建通道（默认 `new SyncChannel()`，支持 `options.createTransport` 注入 mock）→ 先注册 `subscribe` → 初始化 `focusedAt = document.hasFocus() ? getSyncTimestamp() : 0` → 采样并写入本地 bounds → 立刻广播 `WINDOW_BOUNDS`。
  - 因为 `BroadcastChannel` 不会把消息回传给同一个发送实例 [2]，本地 bounds、本地输入以及本窗在 `PRESENT` 下触发的 `sendLoadLevel` / `sendResetLevel` 都必须同步更新本地状态或直接触发本地回调。
- **60Hz 节流与终帧保真**：
  - 可见窗口用 `requestAnimationFrame` 采样 `getMyWindowBounds(mode, focusedAt)`。
  - 编写 `hasBoundsChanged(a, b)` 对比 `viewportX`、`viewportY`、`width`、`height`、`focusedAt`（**显式排除 `aliveAt`**）。
  - **关键规则**：始终拿当前采样值与 **`lastSentBounds`（上一次实际广播出去的值）** 对比，而不是与上一帧采样值对比；当有变化且 `now - lastSentAt >= 16` 时立刻发送并更新 `lastSentBounds` / `lastSentAt`，确保高刷屏（120Hz）拖拽停止的最后一帧绝不被吞掉。
  - 在 `focus`、`resize`、`visibilitychange`（恢复可见）事件发生时立刻强制广播一次最新 `WINDOW_BOUNDS`。
- **心跳、存活判定与低频变更通知**：
  - 独立 `setInterval`（默认 `500ms`）：刷新 `aliveAt` 广播 `WINDOW_BOUNDS`，并扫描所有远端 peer 的本地接收时间戳 `lastSeenLocalAt`（用 `getSyncTimestamp()` 记录）；超过 `staleTimeoutMs`（默认 `3000ms`）未更新的 peer 判定为“暂时失联”，从活跃窗口表和 `inputBySource` 中剔除。后台标签 rAF 会暂停、定时器可能延迟 [3]，收到新消息时立即恢复，不把超时视为永久关闭。
  - 仅当活跃窗口集合的成员（online modes）发生变化时触发 `onWindowsChange(getWindows())`，不在每帧位置移动时触发。
- **权威快照分发与晚到窗口补发**：
  - `publishSnapshot(snapshot)`：非 `present` 直接忽略；`present` 缓存 `lastSnapshot`、记录 `lastSnapshotSentAt` 并广播 `WORLD_SNAPSHOT`。
  - 当 `present` 收到一个原本不在线（新打开或刚恢复）的远端窗口发来的 `WINDOW_BOUNDS` 且 `lastSnapshot !== null` 时，立刻补发一次 `WORLD_SNAPSHOT`（无需新增握手协议）。
  - 在 `present` 的 500ms 心跳中，若 `lastSnapshot !== null` 且距上次发送已超过 `500ms`（如暂停/通关画面静止），自动低频补发一次。
  - `past` / `future` 收到 `WORLD_SNAPSHOT` 后仅回调 `onSnapshot` 并记录 `lastSnapshotAt`，绝不反向转发。
- **控制消息**：
  - `sendLoadLevel(levelId)` / `sendResetLevel()` 广播对应 `LOAD_LEVEL` / `RESET_LEVEL`；若当前窗口本身是 `present`，同时直接触发本地 `onLoadLevel` / `onResetLevel`。
  - 收到远端 `LOAD_LEVEL` / `RESET_LEVEL` 时触发对应回调。
- **退出与 StrictMode 安全清理**：
  - 监听 `window` 的 `pagehide`：先清空并尽力广播 `EMPTY_INPUT`（非 `present`），再尽力发送 `{ type: 'WINDOW_CLOSED', mode }`，最后调用 `dispose()`。
  - `dispose()` 幂等：取消 rAF、清除心跳定时器、移除全部 window/document 监听、销毁键盘 tracker（若有未释放键则尽力广播一次 `EMPTY_INPUT`）、退订并关闭 channel；**绝不在 `dispose()` 中发送 `WINDOW_CLOSED`**。
  - `PRESENT` 退出后，`PAST` / `FUTURE` 通过 `onWindowsChange` / `getMissingModes()` 感知并提示用户重开 `PRESENT`；MVP 不做主节点选举。

**验收**：移动窗口后对端及时同步且停手终帧精确；静止时维持 500ms 心跳；晚开或刷新子窗 1 秒内收到快照；关闭和 3 秒失联后无幽灵覆盖、无残留按键；恢复后立刻重新参与；React StrictMode 双挂载不产生双份循环且不误发 `WINDOW_CLOSED`。

---

### 阶段 5：调试、自动化验证与联调交付

1. **调试辅助与统一入口**：
   - 新增 `src/sync/debug.ts`（定义 `SyncDebugState` 类型与格式化辅助，供 P4 接入开发浮层显示 mode、视口原点、focusedAt、在线/缺失状态、输入和快照状态）。
   - 新增 `src/sync/index.ts` 统一导出 P1 全部公共 API。
2. **自动化回归测试（零新增依赖）**：
   - 本机环境为 Node 23，装完项目依赖后可复用 Vite 自带的 `esbuild` 将测试脚本打包到 `/tmp` 并用 Node 原生 `node --test` 执行，无需改动 `package.json` 依赖。
   - 测试用例放在 `tests/sync.test.ts`（或确保不污染生产 bundle 且 `npm run build` 零报错），覆盖以下核心回归点：
     1. `overlap`：部分重叠、完全包含、贴边返回 `null`、四边左闭右开、`focusedAt` 高者胜出、平局按 `future > past > present`、无覆盖默认 `present`。
     2. `input`：多键同动作松其一不丢失、左右互斥归零、多来源独立释放不互清、`isInputStateEqual`。
     3. `windowManager`：`launchAllWindows` 按 `present → past → future` 顺序、部分/全部拦截统计、`activeModes` 在线时不重复 `window.open`、停靠 DevTools 时 `borderX` 钳制与校准偏移生效。
     4. `runtime`（注入 mock `SyncTransport`）：先订阅后广播、StrictMode 双挂载不发 `WINDOW_CLOSED`、`pagehide` 发 `WINDOW_CLOSED`、60Hz 节流不吞停手终帧、3s 失联剔除覆盖与输入、新消息恢复、新 peer 上线自动收到 `PRESENT` 补发快照、同帧快按 `jump`/`restart` 边沿锁存生效、本地 `sendLoadLevel`/`sendResetLevel` 回环触发。
3. **构建与实机验收**：
   - 运行 `npm run build` 必须 0 错误通过。
   - 在真实 Chrome（macOS 本机验证，Windows 与队友协作验证，未测项明确记录）完成联调验收：一键开三窗与弹窗拦截单窗补开、拖动对齐（参考点误差约 1px 内）、焦点切换不断控、关闭与重开恢复、完整走通 Level 1。

#### P2 / P4 最小接入参考

```ts
// P4: GameViewport.tsx useEffect 示例
const sync = startSync(mode, {
  onSnapshot: (snap) => { latestSnapshotRef.current = snap; },
  onLoadLevel: (id) => { if (mode === 'present') engine.loadLevel(id); },
  onResetLevel: () => { if (mode === 'present') engine.resetLevel(); },
  onWindowsChange: (wins) => { setActiveModes(Object.keys(wins) as TimelineMode[]); },
});
return () => sync.dispose();

// P2: PRESENT 固定物理步示例
const windows = sync.getWindows();
const input = sync.getInput();
snapshot = stepPhysics(snapshot, level, input, windows, FIXED_DT);
sync.publishSnapshot(snapshot);
renderFrame(ctx, mode, level, snapshot, sync.getMyBounds());
```

---

## 提交与团队合并

建议后续提交顺序（与实施阶段对齐）：

1. `feat(sync): launch and reopen timeline windows`
2. `feat(sync): resolve desktop overlap ownership`
3. `feat(sync): forward and clear cross-window input`
4. `feat(sync): track peers and distribute snapshots`
5. `test(sync): verify lifecycle and integration behavior`

个人分支最终按团队约定向 `main` 发起 PR，或先合入团队的 `feat/sync`；不要直接覆盖共享分支。此分支已经包含 `c52bf69`，合并时可正常复用该修复。

## 当前环境限制与后续范围

- 环境基线已完成：依赖由用户安装，Agent 已独立跑通 TypeScript + Vite 构建；阶段 5 继续执行完整回归与构建。
- 固定 channel 名和仅 `mode` 标识意味着 MVP 面向单场游戏。多个独立游戏会话、窗口实例 ID、精确故障检测和自动接管属于后续协议扩展，不在本轮引入。
- 不在本轮实现关卡、物理、故事视频、AWS 部署或跨设备同步。

## 浏览器行为参考

以下为实施约束的参考文档；具体平台行为仍需实机验证。

1. [MDN：window.open 与弹窗限制](https://developer.mozilla.org/en-US/docs/Web/API/Window/open)
2. [MDN：BroadcastChannel 消息与发送者行为](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel)
3. [MDN：页面可见性与后台节流](https://developer.mozilla.org/en-US/docs/Web/API/Page_Visibility_API)
4. [MDN：performance.timeOrigin 与跨上下文时间戳](https://developer.mozilla.org/en-US/docs/Web/API/Performance/timeOrigin)

## 执行记录（Milestone 1 / P1）

- 本轮范围：团队 Milestone 1 的 P1 多窗口与同步部分，按本文阶段 0 → 5 实施。
- 阶段 0 已完成：用户在本机安装依赖后，Agent 复查 `npm run build` 成功（TypeScript + Vite 6.4.6）；采用本文冻结接口，不修改共享协议或其他人员目录。
- 开始实施时本文已有用户更新的执行规格；保留这些更新，并随首个功能提交记录。

| 阶段 | 状态与证据 | 提交 |
| --- | --- | --- |
| 1 | 三窗口启动、复用、拦截与屏幕布局；14 项测试通过 | `6b18498` |
| 2 | 校准、边框钳制与覆盖判定；新增 18 项测试通过 | `b7fb7d5` |
| 3 | 物理键映射、输入合并与释放；新增 17 项测试通过 | `16a2b6b` |
| 4 | 生命周期、位置/心跳、快照、输入锁存；31 项测试通过 | `eada385` |
| 5 | 调试与统一入口、接入说明、真实 Node BroadcastChannel 集成、回归补齐；自动化共 91 项，另有独立浏览器测试页 | 本阶段提交 |

验证命令：`node tests/run.mjs`（复用 esbuild，临时产物自动清理）及 `npm run build`。不修改 package.json，不新增依赖。

实机验收边界：Chrome 已发现，但启动 Vite 被执行环境拒绝（`listen EPERM 127.0.0.1:5173`），所以没有宣称真实弹窗/拖动对齐已经通过。浏览器测试页、启动方法和逐项检查见 [P1_SYNC_VALIDATION.md](./P1_SYNC_VALIDATION.md)。完整 Level 1 需 P2/P4 接入，Windows 验证亦待队友协作。

按阶段建立了独立 PR 快照分支；GitHub push 因 DNS 解析失败受阻，实际远端 PR 尚未创建。正文与命令见 [P1_SYNC_PR_HANDOFF.md](./P1_SYNC_PR_HANDOFF.md)。
