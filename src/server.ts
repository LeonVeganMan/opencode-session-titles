import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { join } from "node:path"
import { Plugin } from "@opencode/plugin"
import { retry } from "./retry"
import { cleanTitle, due, parseConfig, prefixedTitle, projectLabel, titlePrompt, transcriptTail, type Config } from "./title"

const CONFIG_PATH = join(homedir(), ".config/opencode/opencode-session-titles.json")

// The automatic rename runs server-side so it works from every client (TUI,
// Desktop, web) against the same sessions. The TUI part keeps only the
// manual `/title` command; keeping the listener in both would rename twice.
// Manual renames (native rename command, explicit `/title` text) write the
// title verbatim: prefixFix below gives them the project prefix too.
export default Plugin.define({
  id: "opencode-session-titles",
  async setup(context) {
    let config: Config = parseConfig(null)
    const counts = new Map<string, number>()
    const busy = new Set<string>()

    // Config is read once per plugin load: editing the file needs a reload.
    const loaded = readFile(CONFIG_PATH, "utf8")
      .then((raw) => {
        config = parseConfig(JSON.parse(raw))
      })
      .catch(() => {})

    async function generate(sessionID: string, maxLength: number) {
      const messages = await context.session.context({ sessionID }).catch(() => [])
      const tail = transcriptTail(messages)
      const question = titlePrompt(maxLength, config.language)
      const prompt = tail ? `${question}\n\nConversation tail:\n${tail}` : question
      // A fresh server has an empty model catalog for a moment: retry that 503.
      // model.default() returns a located wrapper: { location, data: Model.Info }.
      const selected = await context.model.default().catch(() => undefined)
      const ref = (selected as { data?: { providerID?: string; id?: string } } | undefined)?.data
      const generated = await retry(async () =>
        ref?.providerID && ref?.id
          ? context.experimental.generate.text({
              model: { providerID: ref.providerID, id: ref.id },
              prompt,
            })
          : context.generate.text({ prompt }),
      )
      return generated?.text ?? ""
    }

    async function rename(sessionID: string) {
      if (busy.has(sessionID)) return
      busy.add(sessionID)
      try {
        const session = await context.session.get({ sessionID }).catch(() => undefined)
        const directory =
          (session as { location?: { directory?: string } } | undefined)?.location?.directory ??
          context.location.directory
        // One plugin instance per location, but the event stream is global and
        // delivered events carry no location: only the owning instance renames.
        if (directory !== context.location.directory) return
        const prefix = `[${projectLabel(directory, config.projects)}] `
        // The prefix comes out of the title budget, not on top of it.
        const budget = Math.max(8, config.maxLength - prefix.length)
        const raw = cleanTitle(await generate(sessionID, budget), budget)
        if (!raw) {
          console.error("auto-title: the model returned nothing")
          return
        }
        await context.session.update({ sessionID, title: prefix + raw })
      } catch (error) {
        // A hidden or deleted session has no title to fix: log it, don't toast.
        if (!String(error).includes("SessionNotFoundError")) console.error("auto-title:", String(error))
      } finally {
        busy.delete(sessionID)
      }
    }

    // Manual renames carry no project prefix (the tab strip shows only the
    // title), so add it here. Our own update re-emits the event, and the
    // already-prefixed title makes the second pass a no-op.
    async function prefixFix(sessionID: string) {
      if (busy.has(sessionID)) return
      busy.add(sessionID)
      try {
        const session = await context.session.get({ sessionID }).catch(() => undefined)
        const directory =
          (session as { location?: { directory?: string } } | undefined)?.location?.directory ??
          context.location.directory
        // Same ownership rule as rename(): only the owning instance acts.
        if (directory !== context.location.directory) return
        const title = (session as { title?: string } | undefined)?.title ?? ""
        const next = prefixedTitle(title, projectLabel(directory, config.projects), Object.values(config.projects))
        if (next) await context.session.update({ sessionID, title: next })
      } catch (error) {
        // A hidden or deleted session has no title to fix: log it, don't toast.
        if (!String(error).includes("SessionNotFoundError")) console.error("auto-title prefix:", String(error))
      } finally {
        busy.delete(sessionID)
      }
    }

    const controller = new AbortController()
    void loaded
      .then(async () => {
        for await (const event of context.event.subscribe({
          types: ["session.execution.succeeded", "session.renamed", "session.updated"],
          signal: controller.signal,
        })) {
          const data = event.data as
            | { sessionID?: string; id?: string; info?: { id?: string }; session?: { id?: string } }
            | undefined
          const sessionID = data?.sessionID ?? data?.info?.id ?? data?.session?.id ?? data?.id
          if (!sessionID) continue
          // Magic Context's dreamer runs in hidden automation sessions (ses_aut_*):
          // the session API answers 404, so there is no title to set.
          if (sessionID.startsWith("ses_aut_")) continue
          if ((event as { type?: string }).type === "session.execution.succeeded") {
            const count = (counts.get(sessionID) ?? 0) + 1
            counts.set(sessionID, count)
            if (due(count, config)) void rename(sessionID)
          } else {
            void prefixFix(sessionID)
          }
        }
      })
      .catch((error) => {
        if (!controller.signal.aborted) console.error("auto-title: event stream failed:", String(error))
      })

    return () => controller.abort()
  },
})
