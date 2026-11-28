完成 Milestone 1 的 P1 键盘采集与输入合并部分。游戏按键按物理 code 跟踪，同一动作绑定多个键时松开其中一个不会丢失另一键的输入；多个来源合并后，左右同时按下归零。

- 增加纯函数 `codesToInputState()`、`mergeInputStates()`、`isInputStateEqual()` 及只读 `EMPTY_INPUT`。
- 增加 `createKeyboardTracker()`，只在动作状态变化时回调，过滤重复按下、输入法组合、编辑区域和 Ctrl/Meta/Alt 快捷键。
- 失焦、页面隐藏、显式清空或销毁时释放按键；即使释放事件进入编辑区域或带有修饰键，也清理此前已跟踪的键，避免卡键。
- 销毁幂等，移除全部监听；返回状态副本，避免调用方修改内部状态。

验证：`node tests/run.mjs input`，17 项通过；此前两阶段 32 项通过，累计 49 项；`npm run build` 通过。

本 PR 以 `feat/xiawuuu-sync-stage-2` 为基线，仅包含阶段 3 提交 `16a2b6b`。跨窗口消息转发及 jump/restart 单帧边沿锁存将在阶段 4 的 runtime 汇总侧接入，此 PR 不修改共享协议或其他人员目录。
