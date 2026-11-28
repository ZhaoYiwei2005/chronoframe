# P1 Milestone 1 分阶段 PR

各阶段在 `feat/xiawuuu-sync` 开发并提交，再创建阶段快照分支。后续 PR 以前一阶段分支为基线，便于分别审查对应阶段的改动。

**远端状态：阶段 1–5 的 PR 均尚未创建。** 每个阶段完成后保留对应本地快照分支；推送曾因无法解析 `github.com` 失败，`gh auth status` 也报告登录状态异常。下列内容是待执行的 PR 材料，不代表已提交到 GitHub。

| 阶段 | Head 分支 | Base 分支 | 功能提交 | PR 标题 | 正文文件 |
| --- | --- | --- | --- | --- | --- |
| 1 | `feat/xiawuuu-sync-stage-1` | `main` | `6b18498` | `[P1/阶段 1] 三窗口启动、拦截检测与安全重开` | [phase-1.md](./pr/phase-1.md) |
| 2 | `feat/xiawuuu-sync-stage-2` | `feat/xiawuuu-sync-stage-1` | `b7fb7d5` | `[P1/阶段 2] 桌面坐标校准与重叠时间线归属` | [phase-2.md](./pr/phase-2.md) |
| 3 | `feat/xiawuuu-sync-stage-3` | `feat/xiawuuu-sync-stage-2` | `16a2b6b` | `[P1/阶段 3] 键盘采集、输入合并与释放清理` | [phase-3.md](./pr/phase-3.md) |
| 4 | `feat/xiawuuu-sync-stage-4` | `feat/xiawuuu-sync-stage-3` | `eada385` | `[P1/阶段 4] 窗口同步、输入锁存与权威快照分发` | [phase-4.md](./pr/phase-4.md) |
| 5 | `feat/xiawuuu-sync-stage-5` | `feat/xiawuuu-sync-stage-4` | 见阶段 5 分支 HEAD | `[P1/阶段 5] 调试入口、完整回归与接入文档` | [phase-5.md](./pr/phase-5.md) |

阶段 1 相对 `main` 还包含先前已提交的统一时间戳修复和计划文档；正文已明确说明。后续 PR 相对前一阶段分支只包含对应阶段功能、测试与必要文档。

## 创建流程

先确保本机可以访问 GitHub，且 `gh auth status` 成功。若网络恢复后仍报告凭据无效，再通过 `gh auth login -h github.com` 重新登录。

在仓库根目录执行；使用 `--body-file` 保留正文换行和代码标识：

```bash
cd "/Users/xiawuuu/Documents/Year 3/Camhack/chronoframe"
gh auth status

git push -u origin feat/xiawuuu-sync-stage-1
gh pr create --repo ZhaoYiwei2005/chronoframe --base main --head feat/xiawuuu-sync-stage-1 --title '[P1/阶段 1] 三窗口启动、拦截检测与安全重开' --body-file docs/pr/phase-1.md

git push -u origin feat/xiawuuu-sync-stage-2
gh pr create --repo ZhaoYiwei2005/chronoframe --base feat/xiawuuu-sync-stage-1 --head feat/xiawuuu-sync-stage-2 --title '[P1/阶段 2] 桌面坐标校准与重叠时间线归属' --body-file docs/pr/phase-2.md

git push -u origin feat/xiawuuu-sync-stage-3
gh pr create --repo ZhaoYiwei2005/chronoframe --base feat/xiawuuu-sync-stage-2 --head feat/xiawuuu-sync-stage-3 --title '[P1/阶段 3] 键盘采集、输入合并与释放清理' --body-file docs/pr/phase-3.md

git push -u origin feat/xiawuuu-sync-stage-4
gh pr create --repo ZhaoYiwei2005/chronoframe --base feat/xiawuuu-sync-stage-3 --head feat/xiawuuu-sync-stage-4 --title '[P1/阶段 4] 窗口同步、输入锁存与权威快照分发' --body-file docs/pr/phase-4.md

git push -u origin feat/xiawuuu-sync-stage-5
gh pr create --repo ZhaoYiwei2005/chronoframe --base feat/xiawuuu-sync-stage-4 --head feat/xiawuuu-sync-stage-5 --title '[P1/阶段 5] 调试入口、完整回归与接入文档' --body-file docs/pr/phase-5.md
```

每次创建成功后记录返回的 PR URL。重复执行前先用 `gh pr list --repo ZhaoYiwei2005/chronoframe --head <分支名> --state all` 确认是否已有 PR，避免重复创建。前置 PR 合并后，复查后续 PR 的 base 和差异，再安排合并；本流程不自动合并任何 PR。
