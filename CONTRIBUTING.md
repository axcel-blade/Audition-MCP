# Contributing

Thanks for helping improve Audition MCP.

## Ground rules

- **pnpm only.** Never commit `package-lock.json` or `yarn.lock`.
- **Never fake success.** A tool reports success only when Audition did the work.
- **No arbitrary execution.** Each tool maps to a fixed operation in `audition-scripts/bridge.jsx`. Never add one that runs code or shell commands from the client.
- Follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Setup

```powershell
corepack enable
pnpm install
pnpm build
pnpm test
```

See [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for the layout and how to add a tool.

## Before opening a pull request

```powershell
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm docs:tools             # if you changed tools
```

If you changed `audition-scripts/`, also try it in Audition and say which version you used. If you could not, say so.

## Branches and commits

- Branch from `develop` (`feature/...`, `fix/...`, `docs/...`); pull requests target `develop`.
- `main` holds releases. It changes only through `release/...` branches, and `hotfix/...` branches for urgent fixes.
- `main` and `develop` are protected: a pull request needs passing CI and one approval.
- Markdown file names are uppercase, such as `TEST_REPORT.md`.
- Keep commits focused, and say *why* in the message.
- Do not add bots or AI tools as co-authors.
- List user-visible changes under `## Unreleased` in `CHANGELOG.md`.

## Releasing (maintainers)

1. Branch `release/X.Y.Z` from `develop`. Set the version in `package.json`, and rename `## Unreleased` in `CHANGELOG.md`
   to `## X.Y.Z — YYYY-MM-DD`, with a new empty `## Unreleased` above it.
2. Merge it into `main` with a pull request.
3. Run **Actions > Release > Run workflow** on `main` with the version. Tick *dry run* first to preview.
   It runs all checks, tags the commit and creates the GitHub Release.
4. **CD** then builds `audition-mcp-X.Y.Z.zip`, test-installs it, attaches it to the release and refreshes the site.
5. Merge `main` back into `develop` with a pull request, then delete the release branch.

One-time setup for the site: set Settings > Pages > Source to **GitHub Actions**, and add the repository variable `PUBLISH_SITE` = `true`.
The Release workflow can also set the version itself if you skip step 1, but it must then push to the protected `main`,
which needs a `RELEASE_TOKEN` secret (fine-grained token with *contents* and *actions* write).

## Bugs and ideas

Use the issue templates. For security problems, follow [SECURITY.md](SECURITY.md) instead.
