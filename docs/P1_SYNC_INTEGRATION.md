# P1 同步模块接入说明

本文供 P2 / P4 接入 Milestone 1。P1 只交付 `src/sync/` 和测试，没有改动游戏引擎或 React 页面。统一入口为 `src/sync/index.ts`；以下示例中的引擎回调由 P2 提供，不代表现有引擎已实现这些方法。

## P4：启动与补开窗口

从真实按钮点击回调同步调用，不要在 `window.open` 前等待异步操作：

```ts
import { launchAllWindows, launchWindow } from '../sync';
import type { TimelineMode } from '../shared/types';

function handleLaunch(levelId: string) {
  const result = launchAllWindows(levelId);
  setBlockedModes(result.blocked); // 交给 PopupHelpBanner 展示。
}

function handleReopen(mode: TimelineMode, levelId: string) {
  const sync = syncRef.current;
  if (!sync) return;
  const activeModes = Object.keys(sync.getWindows()) as TimelineMode[];
  const opened = launchWindow(mode, levelId, { activeModes });
  if (!opened) setBlockedModes([mode]);
}
```

`LaunchResult.opened` 包含成功打开和已知在线的窗口。已有本地句柄时只聚焦，不导航；传入 `activeModes` 可保护其他上下文已打开、当前页面却没有句柄的窗口。`forceReload: true` 会明确重新导航，不用于普通补开。换关应调用 `sync.sendLoadLevel(levelId)`。

Hub 刷新后本地句柄会丢失。若 P4 要支持刷新后的启动按钮，应通过 `SyncChannel` 维护只读在线表（订阅 `WINDOW_BOUNDS` / `WINDOW_CLOSED`，并清理过期条目），等收到心跳后将该表作为 `activeModes` 传入。不要在 Hub 上调用 `startSync('present')`，否则会占用游戏的 PRESENT 身份。

生成的 URL 保持当前 origin 和 pathname，附带 `mode` 与 `levelId`。首次 PRESENT 启动由 P4 读取 `levelId` 并交给 P2 初始化，默认关卡为 `level-1`。PAST / FUTURE 首次快照前显示等待状态，不自行开局。

## P4：GameViewport 生命周期

每个游戏窗口只创建一个运行期。下面的 `loadLevel` / `resetLevel` 回调需保持引用稳定，避免每次 React 渲染都重建同步实例。

```ts
import { startSync } from '../sync';
import type { SyncHandle } from '../sync';
import type { TimelineMode } from '../shared/types';
import type { WorldSnapshot } from '../shared/protocol';

const syncRef = useRef<SyncHandle | null>(null);
const latestSnapshotRef = useRef<WorldSnapshot | null>(null);

useEffect(() => {
  latestSnapshotRef.current = null;
  const handle = startSync(mode, {
    onSnapshot(snapshot) {
      latestSnapshotRef.current = snapshot; // 仅 PAST / FUTURE 收到快照时触发。
    },
    onLoadLevel(levelId) {
      if (mode === 'present') loadLevel(levelId);
    },
    onResetLevel() {
      if (mode === 'present') resetLevel();
    },
    onWindowsChange(windows) {
      setActiveModes(Object.keys(windows) as TimelineMode[]);
    },
  });
  syncRef.current = handle;
  return () => {
    syncRef.current = null;
    handle.dispose();
  };
}, [mode, loadLevel, resetLevel]);
```

`dispose()` 会停止循环、心跳和所有监听，清空按键，并且可以重复调用。它不广播 `WINDOW_CLOSED`，因此 React StrictMode 的试挂载不会误报关窗；真实页面离开由 runtime 的 `pagehide` 处理。

`onWindowsChange` 只在在线成员变化时触发，适合 React 中的缺失窗口提示。位置更新不会每帧触发 React state；P2 每个物理步直接读取 `getWindows()`。PAST / FUTURE 发现 PRESENT 缺失时暂停并提示重开，不接管游戏权威。

## P2：固定物理步、输入与快照

### 已提供的 GameViewport 循环适配器

`startViewportLoop` 已实现于 P1 目录，并由 `src/sync/index.ts` 导出。以下为 P1 提供的确定接入约定，尚未由 P2/P4 联调确认；不代表 GameViewport 已接入。

| 职责 | 执行方 | 规则 |
| --- | --- | --- |
| 窗口位置、输入转发、心跳 | startSync | 独立生命周期，不推进游戏时间 |
| 物理 | PRESENT 的 viewport loop | 固定 1/60 秒，每物理步仅读一次 getInput |
| 快照发布 | PRESENT 的 viewport loop | 本帧子步完成后发布当前引擎状态 |
| 渲染 | 每个 viewport loop | 每个可见 rAF 绘制一次；lens 只读最新快照 |
| 清理 | P4 effect cleanup | 先 loop.dispose，再 sync.dispose |

```ts
import { startSync, startViewportLoop } from '../sync';

// 放在同一个 useEffect 中；state / level 由 P2 管理，以下变量不是新增引擎 API。
let latestRemote: WorldSnapshot | null = null;
const sync = startSync(mode, {
  onSnapshot: snapshot => { latestRemote = snapshot; },
  onLoadLevel: id => { if (mode === 'present') loadLevel(id); },
  onResetLevel: () => { if (mode === 'present') resetLevel(); },
});
const loop = startViewportLoop({
  mode, sync,
  getSnapshot: () => mode === 'present' ? state : latestRemote,
  step: (input, windows, dt) => {
    state = stepPhysics(state, level, input, windows, dt);
  },
  render: (snapshot, bounds) => renderFrame(ctx, mode, level, snapshot, bounds),
  isPaused: () => paused,
});
return () => { loop.dispose(); sync.dispose(); };
```

使用该适配器后，不要另建第二个物理循环，也不要在外部重复 publishSnapshot。P2 仍负责 jump/restart 的上升沿判断、事件记录和 worldAnchor 策略。窗口变化不直接推进 worldTime。

无首个快照时等待；隐藏时停止物理与渲染，恢复时清空累计时差。长帧追赶上限为 5 个固定步，超过部分丢弃。暂停时保留渲染，停止物理，runtime 继续心跳及缓存快照重播。dispose 不销毁 sync，便于 P4 明确管理两个资源。渲染/物理回调异常时停止循环并抛出异常。

逐个打开的接口已经存在：`launchWindow(mode, levelId, options?) -> boolean`，两参数调用完全支持。按钮必须同步调用；`false` 表示被拦截。补开时建议传入 activeModes，避免其他上下文中的窗口被误导航。

只有 PRESENT 推进游戏世界。每个物理步读取一次输入，完成物理后发布快照：

```ts
const windows = sync.getWindows();
const input = sync.getInput(); // 每个物理步仅此一次；读取会消费 pending 边沿。
const jumpPressed = input.jump && !previousInput.jump;
const restartPressed = input.restart && !previousInput.restart;

// 把 input、jumpPressed、restartPressed 和 windows 交给引擎。
// 引擎完成本步后产生符合 WorldSnapshot 的 snapshot。
previousInput = input;
sync.publishSnapshot(snapshot);
```

- left/right 同时按下时已经归零。`jump` / `restart` 保留按住状态，并至少让两帧之间的快速按下/松开被下一次读取看到。
- P2 仍需要上升沿判断；持续按住 R 会持续返回 `restart: true`，不能每帧重置。
- 不要在 render、HUD 或调试循环里调用 `getInput()`，否则会提前消费动作。调试使用 `sync.getDebugState().input`，该读取不清除锁存。
- 重置后不要把尚未松开的 R 重新视为一次按下；保留或同步边沿历史直到释放。等待物理重新开始时，仍保留一个明确的输入消费点。
- P1 不推进 `worldTime`。`worldTime` / `WorldEvent.at` 是模拟秒数，窗口聚焦和心跳是 `getSyncTimestamp()` 毫秒，两者不能混用。
- `publishSnapshot()` 仅 PRESENT 有效。runtime 缓存最近快照，给新上线窗口补发，并在画面静止时低频发送；不要让 PAST / FUTURE 回传收到的快照。

## P2：坐标与覆盖

窗口 bounds 和世界桌面坐标均为 CSS 像素。Canvas 的高分屏 backing store 由 P2 缩放，不要再给窗口位置乘 `devicePixelRatio`。

```ts
import { resolveTimelineAt } from '../sync';
import { TIMELINE_OFFSET_SEC } from '../shared/types';

const desktopX = snapshot.worldAnchor.x + worldX;
const desktopY = snapshot.worldAnchor.y + worldY;
const owner = resolveTimelineAt(desktopX, desktopY, sync.getWindows());
const localTime = snapshot.worldTime + TIMELINE_OFFSET_SEC[owner];
```

P2 用 `owner` 对应时间评估碰撞。设 `bounds = sync.getMyBounds()`，各窗口渲染平移量为 `(snapshot.worldAnchor.x - bounds.viewportX, snapshot.worldAnchor.y - bounds.viewportY)`。`worldAnchor` 是否随 PRESENT 移动仍由 P2/P4 最终确认，三窗口必须采用同一策略。

默认坐标使用浏览器 chrome 高度估算，可用 `setViewportCalibration({ offsetX, offsetY })` 微调。侧边 DevTools 有边框钳制保护；底部停靠仍影响标题栏估算，联调使用独立 DevTools 窗口。聚焦时间决定的覆盖层级是近似，实机验证应保持 PRESENT 可见；标题栏拖动期间不保证持续接收键盘输入。

## 验证与支持边界

```bash
node tests/run.mjs
npm run build
```

阶段 5：累计 91 项自动测试通过，包含真实 Node BroadcastChannel 集成；TypeScript + Vite 构建通过。独立浏览器测试页面和检查表见 [P1_SYNC_VALIDATION.md](./P1_SYNC_VALIDATION.md)。当前执行环境拒绝启动本地服务器（listen EPERM），因此真实 Chrome 窗口验收尚未执行；**完整 Level 1 和 Windows 联调亦尚未验证**，需 P2/P4 接入后完成。自动化回归不能替代真实窗口位置、弹窗许可及游戏通关验收。

当前固定频道仅支持同一 origin、单场游戏、每个 mode 一个窗口，不支持同时开两局或 PRESENT 自动迁移。心跳目标为 500ms、失联阈值默认为 3000ms；后台节流可能延迟，失联表示暂时不可用，收到新 bounds 后会恢复。
