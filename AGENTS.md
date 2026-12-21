# AGENTS.md - opencode-session-titles

## What this is

A server+TUI plugin for OpenCode V2 that renames the current session with an AI title
built from the user's own prompts. It listens for finished assistant runs,
counts them, and every N runs asks a one-shot model call for a short title.

npm: `opencode-session-titles` · repo: `LeonVeganMan/opencode-session-titles`

## Layout

```
tui.ts                  # Plugin.define({ id: "opencode-session-titles", setup }) — manual /title only
src/server.ts           # server part: automatic rename via ctx.event.subscribe (all clients)
src/title.ts            # Config, DEFAULTS, parseConfig, due, cleanTitle, titlePrompt, transcriptTail
src/retry.ts            # retry/transient: bounded retry for the cold-catalog 503
src/title.test.ts       # bun test
src/retry.test.ts       # bun test
gui/init.ts             # Desktop settings page (gui-experimental): config fields, project labels, live preview
.github/workflows/publish.yml
```

`src/server.ts` wires the automatic rename:

- `context.storage`-free config read once per load from
  `~/.config/opencode/opencode-session-titles.json`
- `ctx.event.subscribe({ types: ["session.execution.succeeded"] })` counting,
  then `rename(sessionID)` via `ctx.session.update`

`tui.ts` wires the manual rename only:

- `context.storage`-free config read once per run from
  `~/.config/opencode/opencode-session-titles.json`
- `rename(sessionID, explicit?)`: builds the title and calls `session.update`
- a keymap command `opencode-session-titles.title` (`alt+t`, palette, `/title`)

Do not re-add the automatic listener to the TUI part: both listening would
rename twice (the `busy` guard is per-process only).

## Commands

```bash
bun test
bun build tui.ts --target=node --external '*'
```

## Hard requirements

**The client takes flat arguments, not the HTTP shape.** `{ path, body }` is what
the OpenAPI spec shows; the typed client flattens it:

```ts
await context.client.session.context({ sessionID })
await context.client.generate.text({ prompt })            // string, not { prompt: {...} }
await context.client.session.update({ sessionID, title })
```

Passing `{ path: { sessionID }, body: {...} }` sends `sessionID: undefined` and
the server answers `InvalidRequestError: Invalid session ID`. Passing
`{ prompt: { prompt } }` to `generate.text` answers
`InvalidRequestError: Expected string at ["prompt"]`.

**Never use `session.generate` for the title.** It resends the whole session to
the model: on a long session that is over a million tokens and the request fails
with `maximum context length`. Only `generate.text` with a bounded prompt works.

**Retry the cold-start 503.** `generate.text` without a model resolves against
the server's global config location, whose model catalog is empty for a moment
after a restart; the first call answers
`ServiceUnavailableError: No model specified and no supported model is available`
(upstream PRs #45447, #62796). `src/retry.ts` retries that tag only, up to 4
attempts 1.5s apart; everything else fails on the first try.

**Skip hidden automation sessions.** Magic Context's dreamer emits
`session.execution.succeeded` for `ses_aut_*` sessions; the session API answers
404 for them (`GET /context` and `PATCH /session/:id`), so `rename` must ignore
that prefix. A `SessionNotFoundError` on update is logged but not toasted: the
session can vanish between the event and the update.

**The title carries the project.** The tab strip and the session list show only
the title, and generated titles repeat across projects ("Release Testing").
`projectPrefix` reads the session directory — server part via
`ctx.session.get(sessionID)?.location.directory` (falling back to the instance's
`ctx.location.directory`), TUI part via `context.data.session.get(sessionID)?.location.directory`
(the API session shape) — and puts `[<label>] ` in front of the generated
title.
The label is the directory basename, or its short form from `projects`
(`{ "winliveaistudio": "Studio" }`). The prefix comes out of `maxLength`, it is
not added on top. An explicit `/title <text>` is stored exactly as typed,
without a prefix.

**Bound the prompt.** The transcript is the last 12 *user* messages only, all
`text` fields flattened, cut to the last 2000 characters. Assistant replies are
noise on that budget.

**`keymap.layer()` has no disposer.** The cleanup function must not call its
result; the layer dies with the setup. Calling it throws
`layer is not a function`.

**OpenTUI theme colors are shade maps.** A `fg` prop needs a string; read
something like `theme.text.muted` or a specific shade, never the map itself.

## Config

`~/.config/opencode/opencode-session-titles.json`, all optional:

```json
{ "every": 10, "first": true, "maxLength": 40, "language": "en" }
```

- `every`: assistant runs between renames.
- `first`: rename on the first run too (otherwise only every N).
- `maxLength`: hard cut applied by `cleanTitle`.
- `language`: code (`en`, `it`) or a name; it goes into the prompt.

The file is read once per plugin load (server and TUI parts): editing it needs a reload/restart.

## Release and install

The npm name matters. `opencode-auto-title` was rejected with
`Package name too similar to existing package opencode-autotitle`, and the
package was first published as `@leonveganman/opencode-auto-title` (now
deprecated). The live name is `opencode-session-titles`.

Trusted publishing needs the package to exist first: `npm trust github` answers
`404` for a name npm has never seen. Order is: publish once by hand with 2FA,
then `npm trust github opencode-session-titles --file publish.yml --repo
LeonVeganMan/opencode-session-titles --allow-publish -y`, then let the tag do
the rest.

`../release.sh patch|minor|major` bumps, commits, tags, pushes and waits for
`npm view` (early-exits when the version is already live). The workflow needs
npm >= 11.5.1 (setup-node 24 ships npm 10 → `ENEEDAUTH`) and
`id-token: write`; it publishes with `--provenance` and no token.

Install with `opencode plugin add opencode-session-titles`: it registers in
`opencode.json` (the package has a server part, so it does not belong in
`cli.json`; keeping it in both would load the TUI part twice). Restart the
TUI so the manual-command part reloads; the server part loads with the
shared service.
Do not keep a clone inside `~/.config/opencode/plugins/` while the npm package
is installed, or the plugin loads twice and `alt+t` is registered twice.

## Debugging

- `opencode plugin list` shows the loaded version.
- `~/.local/share/opencode/log/opencode.log` has `component=plugin` lines; a
  failing command shows only a generic toast, so log real errors.
- The active code is the npm cache copy
  (`~/.cache/opencode/npm/opencode-session-titles@latest/<ts>/node_modules/...`),
  not the working tree: a change needs a release + `plugin update`.
