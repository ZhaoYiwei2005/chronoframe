P2/P4 现在可以从 `src/sync/index.ts` 接入 P1 全部公共 API；新增不会消费输入锁存的调试输出、接入说明及独立多窗口测试页，便于在完整引擎接入前验证同步。

本 PR 基于阶段 4 分支 `feat/xiawuuu-sync-stage-4`。

- 统一导出入口和 `SyncDebugState`，保留 runtime 的类型导出兼容性。
- 补齐真实 Node BroadcastChannel、跨窗口时钟、无 DOM 导入、调试与生命周期回归；累计 91 项自动化测试通过。
- 提供模拟快照的浏览器测试页、逐项实机验收清单及分阶段 PR 材料。
- 不修改 shared、engine、levels、components 或 package.json；不新增依赖。

验证：`node tests/run.mjs` 与 `npm run build` 均通过；测试页另外通过严格 TypeScript 检查与 esbuild 浏览器打包。

真实 Chrome 测试尚未执行：当前环境启动 Vite 返回 `listen EPERM 127.0.0.1:5173`。完整 Level 1 与 Windows 联调待 P2/P4 接入及目标设备验证，未以自动化测试代替这些结果。
