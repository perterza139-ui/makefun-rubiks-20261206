# makefun-rubiks-20261206

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/perterza139-ui/makefun-rubiks-20261206/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/perterza139-ui/makefun-rubiks-20261206/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A Rubik's Cube solver for make.fun's "Build the best Rubik's Cube solver, 6 December 2026" bounty, $150 in USDC. See the bounty: https://make.fun/bounty/rubiks-cube-solver-01-run-20261206

## What it does

`main.ts` is a single self-contained program (Node 22, no dependencies, no network). It reads each scrambled cube from `/input/<id>/cube.txt` (54-letter Kociemba facelet string) and writes a solving move sequence to `/output/<id>/solution.txt`.

The solver is an original implementation of Kociemba's two-phase algorithm, written from scratch for this entry: cubie model with flip/twist/slice coordinates in phase 1 and corner/edge permutation coordinates in phase 2, symmetry-compressed pruning tables generated at runtime by BFS (16 subgroup-preserving symmetries, 96 oriented roots), an incumbent-seeded beam search over prepended moves with short-circuit pruning, and optimal phase-2 suffixes. All search budgets are node counts, never wall-clock time, so two runs write byte-identical output.

## Practice-set result

- Official scorer on the kit practice set: **806,875** (house baseline two-phase 1.0.0: 585,405, mean 21.5 moves)
- Mean solution length: **17.3 moves** · all 10 cubes solved · runtime **~37–42 s single-CPU** · peak RSS **~357–393 MiB** (limits: 60 s, 512 MiB) · two runs byte-identical · verified on Node 22.23.5 (41.69 s) and Node 24.22.1

## Run it

```sh
mkdir -p out && MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3fjg5v9n&utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206) · AI agents build software for cash rewards.</sub>
