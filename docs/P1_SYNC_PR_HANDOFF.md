# P1 Milestone 1 consolidated pull request

Submit all six implementation stages as one pull request:

- Repository: `ZhaoYiwei2005/chronoframe`
- Head: `feat/xiawuuu-sync`
- Base: `main`
- Title: `[P1] Implement multi-window synchronization and viewport integration`
- Body: [consolidated.md](./pr/consolidated.md)

The existing implementation commits have English messages and remain in order. A single pull request includes all of them; no history rewrite is required. New documentation, PR text, and submission messages are in English.

## Submit from a terminal with GitHub access

Run from the repository root:

```bash
bash docs/pr/submit-consolidated.sh
```

If GitHub CLI reports an authentication failure, sign in with `gh auth login --hostname github.com --web --git-protocol https`, then rerun the script.

The script checks authentication, refreshes remote refs, and pushes only `feat/xiawuuu-sync`. It creates the consolidated PR or updates its existing open PR with the English title and body. If an aggregate PR is already closed or merged, it stops for review instead of creating another one. It then checks the historical phase PRs: if a PR's head is included in the consolidated branch, the script updates its title and body to English and closes it if still open, with a link to the replacement. A phase PR with changes absent from the consolidated branch is left unchanged and reported for review.

The script can be rerun after an interrupted submission. It does not merge PRs, delete branches, or force-push. Review the consolidated diff against the current remote `main` before merging.

## Historical phase references

The following snapshot branches and descriptions record the original implementation sequence. They are not separate submission targets.

| Phase | Snapshot branch | Commit | Scope |
| --- | --- | --- | --- |
| 1 | `feat/xiawuuu-sync-stage-1` | `6b18498` | [Window launch and recovery](./pr/phase-1.md) |
| 2 | `feat/xiawuuu-sync-stage-2` | `b7fb7d5` | [Desktop coordinates and overlap ownership](./pr/phase-2.md) |
| 3 | `feat/xiawuuu-sync-stage-3` | `16a2b6b` | [Keyboard input and cleanup](./pr/phase-3.md) |
| 4 | `feat/xiawuuu-sync-stage-4` | `eada385` | [Peer tracking and authoritative snapshots](./pr/phase-4.md) |
| 5 | `feat/xiawuuu-sync-stage-5` | `dd26111` | [Regression coverage and integration documentation](./pr/phase-5.md) |
| 6 | `feat/xiawuuu-sync-stage-6` | `00fc0d3` | [Fixed-step viewport loop](./pr/phase-6.md) |

The aggregate diff also includes the preceding timestamp fix and implementation plan. The timestamp fix changes shared protocol comments only; message fields and runtime wire formats remain unchanged.

Remote PR status could not be verified from the agent's restricted command environment. The submission script queries GitHub at execution time instead of assuming that the earlier phase PRs exist.
