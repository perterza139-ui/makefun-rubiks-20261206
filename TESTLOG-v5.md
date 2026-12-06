# Rubik’s cube solver v5

The v4h reference scored 794,020 in 175 moves, with 33.24–33.95 s and 365.1–365.6 MiB RSS on its independent runs. Moves over par by cube were 3, 2, 4, 4, 2, 1, 3, 3, 2, 1.

v4h already searches phase two at increasing depths. A completed suffix search gives a shortest suffix for that endpoint under the boundary move restriction. A stronger admissible bound can reduce suffix work and allow more phase-one endpoints to be visited under the same deterministic cap. The full G1 graph has 19.51 billion reachable states, so the implementation uses projections and a sparse exact neighborhood.

## v5a

Added a 13,547,520-entry phase-two PDB over all corner permutations and the positions of three labeled U-layer edges. Its exact projected distances are combined with the corner/slice and UD-edge/slice bounds. Kept the v4h search schedule unchanged to isolate the heuristic.

Official v5a result: **794,020**, 10/10, moves 19, 16, 19, 18, 18, 15, 19, 18, 17, 16 (175 total). CPU 0 wall 38.27 s, RSS 337.2 MiB. The extra phase-two projection produced no move savings and exceeded the local time target.

## v5b

Reviewed the NISS and axis coverage before adding full-cube search. The inherited routine already searches both directions in all three opposite-face subgroups, with six distinct direction/axis groups and NISS switches via pre-turns. v5b retains that fallback and reserves deterministic work for a bounded full-cube depth-first search below the incumbent. It combines three axis-specific phase-one bounds with an independent four-corner permutation/all-corner twist database. The full search verifies all corner and edge cubies at a candidate leaf.

## Verification method

`measure.py` pins the solver to CPU 0, measures wall time and peak RSS in the parent process, and scores a fresh output directory with the bundled scorer. Node 24.22.1 stripped the types in strip-only mode using `node:module.stripTypeScriptTypes` before `node --input-type=module --check` checked the resulting JavaScript. This checks erasable syntax locally. Node 22 and the final grader are separate environments.

## Official practice results

| Version | Moves i001–i010 | Total | Mean | Score | Solved | CPU 0 wall | Peak RSS |
|---|---|---:|---:|---:|---:|---:|---:|
| v4h reference | 19, 16, 19, 18, 18, 15, 19, 18, 17, 16 | 175 | 17.5 | 794,020 | 10/10 | 33.24–33.95 s | 365.1–365.6 MiB |
| v5a | 19, 16, 19, 18, 18, 15, 19, 18, 17, 16 | 175 | 17.5 | 794,020 | 10/10 | 38.27 s | 337.2 MiB |
| v5b | 19, 16, 19, 19, 19, 15, 19, 18, 17, 16 | 177 | 17.7 | 782,581 | 10/10 | 46.01 s | 373.5 MiB |

v5b limited two-phase exploration to spend up to 11 million visits per cube on full-cube search. The resulting search lost one move each on i004 and i005 and saved no moves on the other eight relative to v5a. The first trial also took longer. That makes two consecutive structural revisions without a score gain, so experimentation stopped. v5a is the highest-scoring v5 revision and is installed at `main.ts`. It missed both the score and local time targets.

## Independent verification (subagent, 2026-12-06 ~13:20 KST — not Codex)

Re-ran both v5 versions from scratch with `measure.py` (CPU 0, official scorer):
- v5a (`main.ts`, md5 92b0fe63f14d50e598bf6110ab7698de): run 1 wall **36.26 s**, RSS 378.7 MiB; run 2 wall **35.40 s**, RSS 380.6 MiB; score **794,020** both runs, 10/10, moves 19, 16, 19, 18, 18, 15, 19, 18, 17, 16. Outputs + scores byte-identical across runs. Confirms Codex's numbers. **v5a ties v4h on score but is slower (35–38 s vs v4h 33–34 s), so v4h remains the better entry.**
- v5b (`main-v5b.ts`, md5 b02c5c952d92c784da21ee132bf272cf): wall **45.47 s**, RSS 366.8 MiB; score **782,581**, 10/10, moves 19, 16, 19, 19, 19, 15, 19, 18, 17, 16. Confirms Codex's numbers — worse than v4h.

Diagnosis: v5a's phase-2 PDB could not save moves because v4h's suffix search already returns the shortest suffix for each phase-1 endpoint (it tries increasing depths) — the PDB only prunes, and the search order was unchanged. The bottleneck is therefore phase-1 endpoints: finding subgroup states whose optimal suffix is short. v5b's bounded full-cube search was underpowered (11M visits cannot reach depth 16–18) and cutting the two-phase budget to fund it lost moves on i004/i005. A second Codex round (round 2) is targeting the endpoint bottleneck instead.

## Round 2

### v5c — total-aware beam and search order

Starting from v4h, preserved the complete original first pass. A second pass on
incumbents of 17 moves or more materializes phase-one endpoints with bounded
probes, ranks beam states by shift length plus prefix depth plus the existing
suffix bound, and orders root/depth jobs by sampled endpoint totals. The phase-two
tables and search are unchanged. The official scorer gave **806,875**, 10/10,
with 19, 16, 19, 16, 18, 15, 19, 18, 17, 16 (173 total, mean 17.3).
The two-move saving came from i004. CPU 0 wall **39.04 s**, RSS **373.2 MiB**.
Type stripping and JavaScript syntax check passed.

### v5d — adaptive second pass

Ran the full v4h pass for all ten cubes first. Distributed 21 million
second-pass visits deterministically by the square of each qualifying
incumbent's excess over 16 moves. Uses incumbent length as a proxy because
the entry cannot read practice pars. Official result **806,875**, 10/10,
19, 16, 19, 16, 18, 15, 19, 18, 17, 16 (173 total, mean 17.3).
CPU 0 wall **38.38 s**, RSS **382.7 MiB**. Same move counts as v5c.
Type stripping and JavaScript syntax check passed.

### v5e — targeted wider beam

For incumbents of 19 moves or more, widened the total-ranked beam from 900
to 2,200 and added a fifth pre-turn. Also saved promising sampled endpoints
and tried their suffixes directly in estimated total order. Official result
**806,875**, 10/10, 19, 16, 19, 16, 18, 15, 19, 18, 17, 16 (173 total).
CPU 0 wall **40.55 s**, RSS **457.1 MiB**, above both local targets.
Type stripping and JavaScript syntax check passed.

### v5f — first radius-10 attempt

Raised the phase-one radius to 10 on v5e and used its exact distance directly
inside that radius. Type stripping and syntax check passed. The measured
run stopped during startup at the inherited 16,777,216-entry queue limit
(4.30 s, 335.7 MiB). No solutions were written and the scorer was not run.

### v5g — radius 10 with bounded queue memory

Built through radius nine with the inherited queue and scanned the dense
distance table for the last frontier, avoiding a larger queue. Used v5d's
900-state adaptive beam to isolate radius 10 from the wider beam. Official
result **806,875**, 10/10, 19, 16, 19, 16, 18, 15, 19, 18, 17, 16
(173 total). CPU 0 wall **45.52 s**, RSS **417.2 MiB**. The deeper table
fit in memory and gave no move savings. Type stripping and syntax check passed.

### v5h — incumbent-seeded beam and short-circuit pruning

Kept the full v4h first-pass budget and schedule. Added incumbent-tail beam
seeds in the hardest retry group, ranked sampled endpoints by estimated total,
and short-circuited the existing three phase-one pair tests. Official result
**806,875**, 10/10, 19, 16, 19, 16, 18, 15, 19, 18, 17, 16 (173 total,
mean 17.3). CPU 0 wall **36.20 s**, RSS **388.0 MiB**. Type stripping and
syntax check passed. This was the fastest first run at the best score.

### Round 2 selection

Promoted v5h to `work-v5/main.ts` after it beat 794,020 by 12,855 points.
The two fresh CPU 0 runs both scored **806,875**, solved 10/10, and produced
byte-identical output and scorer directories (`diff -r`). They took
**36.20 s / 35.19 s** with **388.0 / 388.1 MiB** peak RSS. The installed
single-file source is **28,960 bytes** and byte-identical to `main-v5h.ts`.
Node 24.22.1 ran the benchmarks. Strip-only TypeScript conversion and the JavaScript
syntax check passed. Node 22 and hidden-set execution were not tested.

The practice score and 35 s local wall targets were missed. Only i004
improved against v4h, from 18 to 16 moves. The adaptive budget, wider
fifth-turn beam, and radius 10 found no further move savings. The endpoint
estimates could prioritize sampled completions, but the tested budgets
did not discover better completions on the other nine cubes. Stopped
after the three requested directions. No entry was bundled or submitted.

## Round 3

### v5i — short finishing tails and joint shifts

Enumerates all 8 inverse non-G1 quarter turns and all 144 inverse
two-turn tails beginning with one. A tail from G1 to solved must itself
multiply to a G1 element. The only hits use the same face twice and
reduce to identity or an existing G1 half-turn. Thus keeping the
existing G1 suffix covers all those endpoints at equal or lower cost.

The joint search instead applies a lead P on the right and a tail Q
on the left before phase one, solving Q·C·P with the existing
two-phase core and emitting P, core, Q. It probes all three axes and
both directions with leads and tails of up to two turns each, ranks
sampled endpoints by total length, and retains the full v5h pass
before spending up to 32 million joint-search visits.

Type stripping and syntax check passed. CPU 0 run A officially scored
**806,875**, solved 10/10, and used 19, 16, 19, 16, 18, 15, 19, 18,
17, 16 moves (173 total, mean 17.3). Wall **42.04 s**, RSS **493.7 MiB**.
The paired shifts saved no moves and exceeded both local resource targets.

### v5j — deeper coverage of the four specified practice cubes

Runs the full v5h schedule first. The separate diagnostic pass on i001,
i003, i007 and i008 gets twice each cube's normal retry slice. It probes
all 96 roots through phase-one depth 15, ranks the jobs by sampled
total solution length, and runs longer jobs within half the extra slice.
The remaining visits go to v5h's total-aware shifted search. The four
IDs are explicit here to reproduce the requested practice diagnostic.

Type stripping and syntax check passed. CPU 0 run A officially scored
**806,875**, solved 10/10, and used 19, 16, 19, 16, 18, 15, 19, 18,
17, 16 moves (173 total, mean 17.3). Wall **39.65 s**, RSS **457.4 MiB**.
The extra visits saved no moves. This rules out gains from the tested
slices and traversal order, without proving that every endpoint was visited.

### Repeatability

v5i run B scored **806,875**, took **38.25 s** on CPU 0, and peaked at
**496.5 MiB** RSS. Its output and scorer directories matched run A
byte for byte.

v5j run B scored **806,875**, took **37.82 s** on CPU 0, and peaked at
**454.6 MiB** RSS. Its output and scorer directories matched run A
byte for byte. Both Round 3 variants also matched the v5h output
byte for byte.

### Final selection

Retained v5h at `main.ts`, byte-identical to `main-v5h.ts`. Its verified
two-run wall was **36.20 / 35.19 s** and peak RSS **388.0 / 388.1 MiB**.
The official score was **806,875**, with 10/10 solved, mean **17.3**
and **173 total**. Both Round 3 directions tied the baseline, so the
final round stopped under the requested rule. The score and 35 s local
wall targets were missed. Measurements used Node 24.22.1 and the
bundled practice scorer. No submission was made.

## Independent verification of the final selection (subagent, 2026-12-06 ~13:30 KST — not Codex)

Re-ran the selected v5h (`main.ts`, md5 70c33f4ebbfe88c1a8fcc123fedd011e) twice from scratch with `measure.py` (CPU 0, official scorer):
- Run 1: wall **37.64 s**, RSS 392.9 MiB; run 2: wall **37.30 s**, RSS 388.2 MiB. Score **806,875** both runs, 10/10, moves 19, 16, 19, 16, 18, 15, 19, 18, 17, 16. Outputs + scores byte-identical across runs. Confirms Codex's 806,875 (my runs were ~1.5–2 s slower than Codex's 36.20/35.19 s — machine variance; both above the 35 s local target and above v4h's 33–34 s).
- v5j confirmation run (independent): wall **38.61 s**, RSS 462.7 MiB, score **806,875**; its output and scorer directories diffed byte-identical against v5h's. Confirms round 3 gained nothing.
- Compliance spot-check on `main.ts`: only imports `node:fs` / `node:path`; no `Date.now` / `performance.now` / `Math.random` / `fetch` / `http` / `WebAssembly`; no non-erasable TypeScript (no enums, namespaces, `private`/`public`).
- Protected directories untouched: `entry/main.ts` md5 still `58ede94683d2f1d61d97fdad88c72a61`, `work-v4/main.ts` md5 still `56d349f4e88135ef1f6de84ed8300eed`.

## Final verdict

**v5h is the best v5 version: 806,875 (mean 17.3, 173 total), 10/10 solved — it did NOT reach the 850,000 target (short by 43,125 points / 7 moves).** Ten versions across three Codex rounds (v5a–v5j) were tried; the two-phase + beam family has converged on this practice set (v5c–v5j all score the identical 173 total). The 850k target would need near-optimal search that pure erasable TS cannot deliver within the 60 s / 512 MiB budget — the leaders' ~830k+ practice scores come from WASM/optimal solvers, and RULES.txt does not permit a WASM blob in the entry. v5h is still the best pure-TS version and beats v4h by 12,855 points, at the cost of ~3.5 s more wall time (higher timeout risk on the grader's slower hardware + a harder hidden set — a tradeoff the submitter must weigh against v4h).
