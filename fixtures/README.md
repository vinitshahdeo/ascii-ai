# Fixtures

Each folder holds one ASCII sample:

- `input.txt`: the text exactly as pasted.
- `expect.json`: hand-written expectations. `nodes` lists labels; `edges` uses `A -> B`, `A <-> B` or `A -- B`, optionally followed by ` : label` and ` {dashed|double}`. Optional keys: `groups` (group label → member labels), `texts`, `unsupported`, `layoutHint`, `warningsInclude`, `minConfidence`.
- `ir.snap.json`: the full IR snapshot, written by Vitest. Update it with `pnpm --filter @ascii-ai/core test -u` after an intended change, and review the diff.

`source` records where a sample came from. Samples marked `synthetic (ChatGPT-style)` and similar were written by hand to imitate each assistant's usual style; they are not captured transcripts.
