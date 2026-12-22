# opencode-session-titles

Renames the OpenCode session every few replies, using a title generated from the
conversation itself.

A new session starts on a placeholder title and keeps it forever. This plugin
asks the session model for a short title on the first reply and then every N
replies after that, so the tab list and the tab bar stay readable.

## Install

```bash
opencode plugin add opencode-session-titles
```

The package registers in `opencode.json` (server part): the automatic rename
then applies from every client. Restart the TUI once so the manual-command
part reloads. Titles set by hand (native rename, `/title <text>`) get the
project prefix added server-side as well, unless they already carry it.

From a clone (development):

```bash
git clone https://github.com/LeonVeganMan/opencode-session-titles
cd opencode-session-titles
# the clone must live outside ~/.config/opencode/plugins if you installed from npm,
# otherwise OpenCode loads the same plugin twice
```

## Configuration

Optional file at `~/.config/opencode/opencode-session-titles.json`. Missing keys keep
their default, and the file is read once at startup.

```json
{
  "every": 10,
  "first": true,
  "maxLength": 40,
  "language": "en",
  "projects": { "winliveaistudio": "Studio" }
}
```

| Key | Default | Meaning |
|-----|---------|---------|
| `every` | `10` | Rename after this many assistant replies. |
| `first` | `true` | Also rename on the first reply, so the session is never left with the placeholder. |
| `maxLength` | `40` | Hard cap for the generated title, prefix included. |
| `language` | `en` | Language asked for the title: a code (`en`, `it`) or a name. |
| `projects` | `{}` | Short project labels keyed by directory name (`winliveaistudio` → `Studio`); the title gets `[Studio] ` in front. |

## Desktop (GUI)

The package also ships a Desktop GUI part (`./gui-experimental`): a **Session titles** settings page in Desktop
Settings with every field above, editable project labels (add, rename, remove), and a live preview of the prefixed
title at the current `maxLength`. Changes save immediately to the same JSON file and take effect on the next
plugin reload.

## How it works

- The server part listens for `session.execution.succeeded`, so the count is
  assistant replies, not user messages — in the TUI, Desktop, and web alike.
- The title comes from `generate.text` with a bounded prompt: the last user
  messages, capped at 2000 characters. A long session is never resent whole.
- The project label from the session directory goes in front of the title in
  brackets (`[Studio] Karaoke render`), so tabs and the session list tell
  projects apart.
- The answer is cleaned (quotes, `Title:` prefix, trailing punctuation) and
  written with `PATCH /api/session/{id}`.
- A failed or empty generation leaves the previous title alone.

The title is generated with a one-shot request that carries only the last few messages, so a long session never resends its whole context (~2000 characters instead of megabytes).

## Development

```bash
bun test
```

Neither part has JSX, so the package needs no OpenTUI peer dependencies: the
parts only import `@opencode/plugin` (server) and `@opencode/plugin/tui`,
which the host resolves at runtime.

## License

MIT

## Manual rename

`alt+t` (or `/title`) renames the current session immediately, from inside the TUI:

- `alt+t`, or `/title` — asks the model for a title from the conversation and applies it
- `/title my short name` — uses the text as it is, no model call

No command file is needed: the slash command ships with the plugin.
