为 P2/P4 提供 GameViewport 循环适配器，避免各自重复创建物理、快照和渲染循环。原有 launchWindow(mode, levelId) 已满足单窗按钮要求。

- PRESENT 固定 60Hz 物理，每步消费一次输入，完成后发布快照。
- PAST/FUTURE 仅渲染最新快照；等待首包、暂停、后台恢复和清理职责明确。
- 长帧最多追赶 5 步；不补算隐藏时间。
- 仅修改 src/sync、测试和文档，不改动 P2/P4 文件。

验证：95 项测试全部通过，npm run build 通过。真实 Chrome 与完整关卡联调仍待完成。

Base: feat/xiawuuu-sync-stage-5
Head: feat/xiawuuu-sync-stage-6
