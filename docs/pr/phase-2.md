完成 Milestone 1 的 P1 桌面坐标和时间线归属部分。重叠点按最近聚焦时间选择覆盖窗口；聚焦时间相同时固定采用 FUTURE → PAST → PRESENT 的优先级，使结果不受对象键顺序影响。

- 增加 `isPointInWindow()`，采用左/上包含、右/下不包含的边界规则；无人覆盖时默认 PRESENT。
- 保留无面积交集返回 `null` 的行为。
- 仅在横向 chrome 宽度差为 0–32px 时估算边框，避免侧边停靠 DevTools 造成巨大横向偏差。
- 增加集中式视口校准接口，拒绝非有限偏移，并避免调用方修改内部校准状态。

验证：`node tests/run.mjs overlap viewport windowManager`，累计 32 项通过；`npm run build` 通过。

本 PR 以前一阶段分支 `feat/xiawuuu-sync-stage-1` 为基线，仅包含阶段 2 提交 `b7fb7d5`。聚焦时间初始化和失联窗口移除由后续 runtime 阶段实现；底部停靠 DevTools 仍会影响标题栏估算，实机对齐应使用独立 DevTools 窗口或校准。
