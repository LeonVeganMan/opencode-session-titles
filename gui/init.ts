import plugin from "@opencode/plugin"
import ui from "@opencode/ui"

// Desktop counterpart of the TUI manual /title command: a settings page over
// the same ~/.config/opencode/opencode-session-titles.json the server and TUI
// parts read once per load. Changes are saved immediately and take effect on
// the next plugin reload (service restart for the server part).
export default plugin.defineWindow((ctx) => {
  const Dialog = ctx.GetService("Dialog")
  const Toast = ctx.GetService("Toast")
  const Process = ctx.GetService("Process")
  const Layout = ctx.GetService("Layout")
  const changed = ctx.CreateSignal()

  const DEFAULTS: Record<string, unknown> = { every: 10, first: true, maxLength: 40, language: "en", projects: {} }
  let state: Record<string, any> | undefined

  async function loadSettings() {
    try {
      const res = await Process.RunAsync({
        program: "sh",
        args: ["-c", "cat ~/.config/opencode/opencode-session-titles.json 2>/dev/null"],
        timeout: 10,
      })
      const parsed = JSON.parse(res.stdout || "{}") as Record<string, any>
      state = { ...DEFAULTS, ...parsed, projects: { ...(parsed.projects ?? {}) } }
    } catch {
      state = { ...DEFAULTS, projects: {} }
    }
    changed.Fire()
  }

  async function saveSettings(next: Record<string, any>) {
    state = next
    const json = `${JSON.stringify(next, null, 2)}\n`
    const quoted = `'${json.replaceAll("'", "'\\''")}'`
    const res = await Process.RunAsync({
      program: "sh",
      args: ["-c", `mkdir -p ~/.config/opencode && printf %s ${quoted} > ~/.config/opencode/opencode-session-titles.json`],
      timeout: 10,
    })
    if (!res.ok) Toast.Error("Session titles: save failed", res.stderr || res.error || "process failed")
    changed.Fire()
  }

  function setSetting(key: string, value: unknown) {
    if (!state) return
    void saveSettings({ ...state, [key]: value })
  }

  async function editProject(key: string) {
    if (!state || state.projects?.[key] === undefined) return
    const text = await Dialog.PromptAsync({ title: `Label for ${key}`, initial: state.projects[key] })
    if (text === null || text === undefined) return
    const projects = { ...state.projects }
    const value = text.trim()
    if (value) projects[key] = value
    else delete projects[key]
    await saveSettings({ ...state, projects })
  }

  async function removeProject(key: string) {
    if (!state) return
    const projects = { ...state.projects }
    delete projects[key]
    await saveSettings({ ...state, projects })
  }

  async function addProject() {
    if (!state) return
    const dir = await Dialog.PromptAsync({ title: "Project directory", placeholder: "Directory basename, e.g. winliveaistudio" })
    if (!dir?.trim()) return
    const label = await Dialog.PromptAsync({ title: `Label for ${dir.trim()}`, placeholder: "Short label, e.g. Studio" })
    if (!label?.trim()) return
    await saveSettings({ ...state, projects: { ...state.projects, [dir.trim()]: label.trim() } })
  }

  function previewText(): string {
    if (!state) return ""
    const keys = Object.keys(state.projects ?? {}).sort()
    const label = (keys.length ? state.projects[keys[0]] : undefined) ?? "project"
    const sample = "Esempio di titolo generato dalla conversazione"
    return `[${label}] ${sample}`.slice(0, Number(state.maxLength ?? 40)).trim()
  }

  ctx.AddCommand({
    id: "open-settings",
    title: "Session titles: Settings",
    group: "Session titles",
    slash: { name: "titles-settings" },
    run: () => Layout.OpenSettings("settings"),
  })

  ctx.AddSettingsPage({
    id: "settings",
    title: "Session titles",
    render: (view: any) => {
      if (!state) {
        void loadSettings()
        return ui.text("Loading settings…", { color: "text-weak" })
      }
      const current = state
      return view.Memo("titles-settings", `${changed.Version()}`, () =>
        ui.col({ gap: 10, pad: 12 }, [
          ui.text("Session titles", { weight: "semibold" }),
          ui.text(`Preview: ${previewText()}`, { color: "text-weak", mono: true }),
          ui.settingsRow(
            { id: "every", title: "Rename every N replies" },
            ui.segmented({
              items: ["1", "5", "10", "20"].map((value) => ({ id: value, label: value })),
              value: String(current.every),
              showLabels: true,
              onChange: view.Handler((event: any) => setSetting("every", Number(event.value))),
            }),
          ),
          ui.settingsRow(
            { id: "first", title: "Rename on first reply" },
            ui.switch({
              checked: current.first === true,
              onChange: view.Handler((event: any) => setSetting("first", event.checked === true)),
            }),
          ),
          ui.settingsRow(
            { id: "maxLength", title: "Max title length" },
            ui.segmented({
              items: ["24", "32", "40", "48", "60", "80"].map((value) => ({ id: value, label: value })),
              value: String(current.maxLength),
              showLabels: true,
              onChange: view.Handler((event: any) => setSetting("maxLength", Number(event.value))),
            }),
          ),
          ui.settingsRow(
            { id: "language", title: "Title language" },
            ui.segmented({
              items: [
                { id: "en", label: "English" },
                { id: "it", label: "Italiano" },
              ],
              value: String(current.language),
              showLabels: true,
              onChange: view.Handler((event: any) => setSetting("language", event.value)),
            }),
          ),
          ui.text("Projects", { weight: "semibold" }),
          ...Object.keys(current.projects).sort().map((key) =>
            ui.row({ gap: 8 }, [
              ui.text(`${key} → ${current.projects[key]}`),
              ui.spacer(),
              ui.button({ text: "Edit", size: "small", variant: "ghost", onPress: view.Handler(() => void editProject(key)) }),
              ui.button({ text: "×", size: "small", variant: "ghost", onPress: view.Handler(() => void removeProject(key)) }),
            ]),
          ),
          ui.button({ text: "+ Project", size: "small", onPress: view.Handler(() => void addProject()) }),
          ui.text("Saved to ~/.config/opencode/opencode-session-titles.json — takes effect on next plugin reload.", {
            color: "text-weak",
          }),
        ]),
      )
    },
  })
})
