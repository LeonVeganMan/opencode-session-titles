export interface ProjectEntry {
  /** Short name shown in the title. */
  label: string
  /** Dot shown in front of the label when `dot` is on. */
  dot?: string
}

export interface Config {
  /** Rename after this many assistant replies. */
  every: number
  /** Also rename on the first reply, so the session is never left on a placeholder. */
  first: boolean
  /** Hard cap for the generated title. */
  maxLength: number
  /** Language for the generated title: a code (en, it) or a name. */
  language: string
  /** Put a colored dot, derived from the project label, in front of the title. */
  dot: boolean
  /** Short label and dot for project directories, keyed by directory basename. */
  projects: Record<string, ProjectEntry>
}

export const DEFAULTS: Config = {
  every: 10,
  first: true,
  maxLength: 40,
  language: "en",
  dot: false,
  projects: {},
}

export function parseConfig(raw: unknown): Config {
  const value = (raw ?? {}) as Partial<Config>
  const every = Number.isFinite(value.every) && (value.every as number) > 0 ? Math.floor(value.every as number) : DEFAULTS.every
  const maxLength =
    Number.isFinite(value.maxLength) && (value.maxLength as number) > 0 ? Math.floor(value.maxLength as number) : DEFAULTS.maxLength
  const projects: Record<string, ProjectEntry> = {}
  if (value.projects && typeof value.projects === "object" && !Array.isArray(value.projects)) {
    for (const [key, entry] of Object.entries(value.projects as Record<string, unknown>)) {
      if (!key.trim()) continue
      if (typeof entry === "string" && entry.trim()) {
        projects[key.trim()] = { label: entry.trim() }
        continue
      }
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        const { label, dot } = entry as { label?: unknown; dot?: unknown }
        if (typeof label === "string" && label.trim())
          projects[key.trim()] = {
            label: label.trim(),
            ...(typeof dot === "string" && dot.trim() ? { dot: dot.trim() } : {}),
          }
      }
    }
  }
  return {
    every,
    first: typeof value.first === "boolean" ? value.first : DEFAULTS.first,
    maxLength,
    language:
      typeof value.language === "string" && value.language.trim() ? value.language.trim() : DEFAULTS.language,
    dot: value.dot === true,
    projects,
  }
}

export function due(count: number, config: Config): boolean {
  if (count <= 0) return false
  if (config.first && count === 1) return true
  return count % config.every === 0
}

const DOTS = ["🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "🟤", "⚪"] as const

function baseName(directory: string): string {
  return directory.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? ""
}

/** Directory basename, or the configured short label for that directory. */
export function projectLabel(directory: string, projects: Record<string, ProjectEntry>): string {
  const base = baseName(directory)
  return projects[base]?.label || base
}

/** Configured dot for the directory, when one was given. */
export function projectDot(directory: string, projects: Record<string, ProjectEntry>): string | undefined {
  return projects[baseName(directory)]?.dot
}

/** Stable fallback color for a label that has no configured dot. */
export function dotFor(label: string): string {
  let hash = 0
  for (const char of label) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0
  return DOTS[hash % DOTS.length]
}

/** Models like to decorate the answer; keep only the title itself. */
export function cleanTitle(text: string, maxLength: number): string {
  return text
    .replace(/^\s*title\s*:\s*/i, "")
    .replace(/^["'`\s]+|["'`\s]+$/g, "")
    .replace(/\s+/g, " ")
    .replace(/[.;,]+$/, "")
    .trim()
    .slice(0, maxLength)
    .trim()
}
