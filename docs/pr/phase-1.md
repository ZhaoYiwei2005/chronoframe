完成 Milestone 1 的 P1 三窗口启动部分。按 PRESENT → PAST → FUTURE 同步打开窗口，分别返回已打开和被拦截的 mode；重复启动优先复用现有窗口，避免重载正在运行的游戏。

- 增加 `buildWindowUrl()` 和 `launchWindow()`，保留当前 origin/pathname，编码关卡参数，并使用固定窗口名。
- 已有句柄或 `activeModes` 表明窗口在线时跳过导航；支持明确的 `forceReload` 和关闭后重开。
- 初始布局限制在可用屏幕区域内，小屏幕缩小请求尺寸。
- 增加无额外依赖的测试运行器及启动回归测试。

验证：`node tests/run.mjs windowManager`，14 项通过；`npm run build` 通过。

本 PR 以 `main` 为基线，因此还包含此前的统一时间戳修复 `c52bf69`、个人实施计划 `85cd705` 及用户更新的执行规格；启动功能提交为 `6b18498`。时间戳修复只更新同步时钟及协议说明，不改变协议字段。实际弹窗和完整 Level 1 联调仍待 P2/P4 接入与浏览器验收。
