# Contributing

Thanks for your interest in improving Strava Bulk GPX Export! This is a small project - feature ideas, bug reports, and code contributions are all welcome.

## Getting the dev environment running

Requirements:

- Node.js **>= 24** (matches the Vite 8 / Rolldown toolchain we build against in CI).
- A Chromium-based browser (Chrome / Brave / Edge / Arc) for loading the unpacked extension.

```bash
git clone https://github.com/mladimatija/strava-bulk-gpx.git
cd strava-bulk-gpx
npm install
npm run build
```

Load the unpacked extension:

1. Open `chrome://extensions`.
2. Toggle **Developer mode** on.
3. Click **Load unpacked**, pick the `dist/` folder.

Iterate with `npm run dev` for HMR, or `npm run build` then click the reload icon next to the extension in `chrome://extensions`.

## What `npm run check` does

`check` is the umbrella command that gates PRs. It runs:

- `npm run lint` - ESLint flat config, type-aware rules for `src/**/*.ts`.
- `npm run format:check` - Prettier verification (use `npm run format` to fix).
- `npm run type-check` - `tsc --noEmit` against the project tsconfig.

CI runs the same three plus the unit tests (`npm run test:unit`) as steps of one **Check** job - all of them, even when an earlier one fails - and then builds and runs the Playwright E2E suite in a second job. Run `npm run check` locally before pushing to avoid the CI ping-pong.

## Pre-commit hooks

`simple-git-hooks` + `lint-staged` are installed; they're activated by `npm install` (via the `postinstall` step). On commit, only staged files are linted/formatted.

If you skip a hook with `--no-verify`, expect CI to catch the same issues.

## Code style

- TypeScript everywhere in `src/`. Build scripts in `scripts/` are Node ESM JS.
- Strict ESLint and Prettier configs are the source of truth; don't manually nudge formatting.
- Functions get JSDoc comments when their behaviour isn't obvious from the name.

## Filing issues

Use the bug report or feature request template (you'll be prompted on https://github.com/mladimatija/strava-bulk-gpx/issues/new/choose). The templates exist to save us back-and-forth - please fill out the version + repro steps, otherwise the issue may sit until I can guess at the missing context.

**Security issues should NOT use the public issue tracker** - please follow the disclosure process in [`SECURITY.md`](SECURITY.md).

## Pull request flow

1. Fork → create a branch → push.
2. Open the PR with the PR template filled in.
3. CI runs `check` + `build`. Green is required for merge.
4. Reviews are usually within a few days; I do this on the side.
5. PRs land as a merge commit, so every commit on your branch ends up on `main` as-is. Keep them focused - one logical change per commit, with a message that says why - and tidy them up before asking for review.

## Releases

Releases are tagged `vMAJOR.MINOR.PATCH`. Pushing a tag triggers `release.yml`, which runs three jobs in turn. **Verify** refuses the tag unless it matches `package.json`'s version, `CHANGELOG.md` has an entry for that version and the tagged commit is on `main`, then runs `check`, the unit tests and the e2e suite. **Release** builds, packages `dist/` as `strava-bulk-gpx.zip`, and attaches it to a GitHub Release whose description is that version's `CHANGELOG.md` section (cut out by `scripts/release-notes.js`), the zip's SHA-256 and GitHub's generated list of merged pull requests. **Store** uploads that same zip to the Chrome Web Store as a draft, if the repository has the credentials (below).

`package.json.version` is the source of truth - `manifest.json.version` is overwritten at build time by `vite.config.ts` (a small `toChromeVersion()` helper strips SemVer prerelease suffixes so Chrome's manifest format stays happy), so don't edit it directly.

To cut a release, bump the version inside the PR and tag only after it's merged - a pushed tag publishes a release, so it must point at reviewed code on `main`:

1. On the PR's branch, bump without tagging and commit it as `chore: bump version to X.Y.Z`:

   ```bash
   npm version minor --no-git-tag-version   # or patch / major; bumps package.json + package-lock.json
   ```

   In the same commit, add `## [X.Y.Z] - YYYY-MM-DD` right under `## [Unreleased]` in `CHANGELOG.md` (the entries collected there become that version's), and if `PRIVACY.md` changed in this release, set its effective date.

2. Let CI pass and merge the PR.
3. Tag the merge commit on `main` and push just that tag:

   ```bash
   git switch main && git pull
   git tag vX.Y.Z            # lightweight tag on the merge commit
   git push origin vX.Y.Z    # triggers release.yml
   ```

4. Once `release.yml` has published the GitHub Release, get its `strava-bulk-gpx.zip` into the Chrome Web Store: by hand through the dashboard, or - with the credentials below - `release.yml` has already uploaded it as a draft. Either way, update the listing texts, screenshots and privacy answers in the dashboard if the release changed them, then submit for review.

### Release descriptions

A release's description comes from `CHANGELOG.md`, so write the changelog entry for the reader of the release page. To fill in a release published before this was automated, or to refresh descriptions after correcting the changelog, run the **Release notes** workflow by hand (Actions → Release notes → Run workflow), for one tag or for all. It replaces the changelog block it wrote before and keeps everything else in a description.

### Uploading to the Chrome Web Store from `release.yml` (optional)

`scripts/upload-to-store.js` uploads the release zip through the [Chrome Web Store API](https://developer.chrome.com/docs/webstore/using-api) (V2). The script skips itself when the `CWS_SERVICE_ACCOUNT_KEY` secret isn't set, so forks and a repository without credentials are unaffected. The key is passed to that one step only, in a job that installs no dependencies and runs no third-party action. It signs in as a Google Cloud [service account](https://developer.chrome.com/docs/webstore/service-accounts), so there is no OAuth consent screen and no refresh token to expire. To turn it on:

1. In a Google Cloud project, enable the Chrome Web Store API and create a service account (it needs no roles). In the Chrome Web Store Developer Dashboard, open the publisher's **Settings** page and add the service account's email address under **Service account**. Then create a JSON key for the service account.
2. Add the whole JSON key file as the repository **secret** `CWS_SERVICE_ACCOUNT_KEY`.
3. Add repository **variables** `CWS_PUBLISHER_ID` (Developer Dashboard → Publisher → Settings) and `CWS_EXTENSION_ID` (the item's 32-character id).
4. Leave the variable `CWS_AUTO_PUBLISH` unset to upload a draft only. Set it to `true` to submit each upload for review straight away - only sensible for releases that change nothing in the listing.

The store rejects an upload whose manifest version isn't higher than the published one, so re-running the workflow for the same tag fails at this step; the GitHub release is already published by then.

Avoid `npm version` without `--no-git-tag-version` (it tags the bump commit on the branch) and `git push --follow-tags` (it pushes that tag, and so publishes a release, before the PR is merged).

## License

By contributing, you agree that your contributions will be licensed under the project's [MIT License](LICENSE).
