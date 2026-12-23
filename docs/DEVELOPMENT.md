# Development

```powershell
pnpm install
```

| Command | Purpose |
|---|---|
| `pnpm dev` | Run the server from source, with reload |
| `pnpm build` | Compile `src/` to `dist/` |
| `pnpm typecheck`, `pnpm lint` | Static checks |
| `pnpm test` | All tests that do not need Audition |
| `pnpm test:e2e` | Live test in the real Audition ([TESTING.md](TESTING.md)) |
| `pnpm docs:tools` | Regenerate [TOOLS.md](TOOLS.md). CI fails if it is out of date. |
| `pnpm pack:release` | Build the release ZIP in `release/`. Run `pnpm build` first. |
| `pnpm smoke` | Check that the built server starts |
| `pnpm --dir site install`, then `pnpm --dir site dev` | Run the install site |

The folders are described in [ARCHITECTURE.md](ARCHITECTURE.md#code).

## Adding a tool

1. Add the operation to `Operations` in `src/audition/types.ts`. TypeScript then asks for it in the mock.
2. Implement it in `OPS` in `audition-scripts/bridge.jsx` and in `mock-adapter.ts`. `bridge.jsx` is ExtendScript (ES3): no `let`,
   arrow functions or JSON. Avoid nested ternaries, which it evaluates from the left. Throw `RETRY` only before anything has changed.
3. Add the tool with `defineTool` in `src/mcp/tools/`. Pick `READ_ONLY`, `WRITE` or `DESTRUCTIVE`. Pass file paths through
   `ctx.paths`, and call `requireConfirm` before anything that loses work.
4. Add a test to `tests/integration/`, and a check in the real Audition to `tests/e2e/live.ts`.
5. Run `pnpm docs:tools`, add the tool to the README table, and update `CHANGELOG.md`.
