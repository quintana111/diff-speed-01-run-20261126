# Compact anchor Myers diff

[![diff-speed-01-run-20261126](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/competitions/diff-speed-01-run-20261126)
[![rank](https://make.fun/badge/diff-speed-01-run-20261126/quintana111/diff-speed-01-run-20261126/rank.svg)](https://make.fun/competitions/diff-speed-01-run-20261126)
[![reward](https://make.fun/badge/diff-speed-01-run-20261126/quintana111/diff-speed-01-run-20261126/reward.svg)](https://make.fun/competitions/diff-speed-01-run-20261126)

A faster drop-in for makefun-diff 1.0.0, entered in
[diff-speed-01-run-20261126](https://make.fun/competitions/diff-speed-01-run-20261126)
on make.fun. It returns exactly makefun-diff's patch for every case, faster.

## How it works

`solve.js` (dependency-free ES module) interns every distinct line — content
plus newline presence — to a small integer id, strips the common prefix and
suffix on ids, then runs Myers's greedy search on `Int32Array`s with a compact
per-`d` trace, reproducing makefun-diff's tie-break exactly: furthest reach
per diagonal, deletion wins ties over insertion, no step past either text's
end, no edge-diagonal pruning, every run of equal lines followed as far as
it goes, first path to both ends wins. Backtracking through the trace rebuilds
that path, and the patch is rendered from its runs with 3 lines of context.

`main.ts` is the harness driver: it reads `/input/cases.json`, answers each
case with `run`, and writes `/output/answers.json`.

## License

MIT — see [LICENSE](LICENSE).
