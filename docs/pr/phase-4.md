完成 Milestone 1 的 P1 同步运行期。PRESENT 接收各窗口输入并发布权威快照；位置广播、心跳与窗口状态清理独立于游戏物理循环运行。

- 增加冻结接口 `startSync()` / `SyncHandle`，支持注入 `SyncTransport`，先订阅后公告本窗位置。
- 位置变化按 16ms 节流，并与最后实际发送的 bounds 比较，保留拖动停止的终帧；独立心跳刷新存活信息。
- 按本地接收时间移除失联窗口及该来源的按键、待消费边沿；新 bounds 到达后恢复。
- PRESENT 缓存快照，新窗口上线即补发，静止时低频重播；本地选关/重置直接回调，避免依赖收到自己的广播。
- 按来源锁存快速 jump/restart；调试读取不消费边沿。`dispose()` 幂等且不发送关闭消息，真实 `pagehide` 才清空输入、公告关闭并销毁。

验证：`node tests/run.mjs runtime`，31 项通过；累计 80 项测试通过；`npm run build` 通过。

本 PR 以 `feat/xiawuuu-sync-stage-3` 为基线，对应提交 `eada385`。未修改共享协议、引擎、关卡或 React 组件。运行期仍限定同源单场游戏、每个 mode 一个窗口；完整 Level 1 与 Windows 实机联调尚未验证。
