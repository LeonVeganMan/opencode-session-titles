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
  /** Short labels for project directories, keyed by directory basename. */
  projects: Record<string, string>
  /** Explicit dot for a project label, keyed by label; unlisted labels hash into the palette. */
  colors: Record<string, string>
}

export const DEFAULTS: Config = {
  every: 10,
  first: true,
  maxLength: 40,
  language: "en",
  dot: false,
  projects: {},
  colors: {},
}

export function parseConfig(raw: unknown): Config {
  const value = (raw ?? {}) as Partial<Config>
  const every = Number.isFinite(value.every) && (value.every as number) > 0 ? Math.floor(value.every as number) : DEFAULTS.every
  const maxLength =
    Number.isFinite(value.maxLength) && (value.maxLength as number) > 0 ? Math.floor(value.maxLength as number) : DEFAULTS.maxLength
  const strings = (input: unknown): Record<string, string> => {
    const out: Record<string, string> = {}
    if (input && typeof input === "object" && !Array.isArray(input)) {
      for (const [key, short] of Object.entries(input as Record<string, unknown>)) {
        if (key.trim() && typeof short === "string" && short.trim()) out[key.trim()] = short.trim()
      }
    }
    return out
  }
  return {
    every,
    first: typeof value.first === "boolean" ? value.first : DEFAULTS.first,
    maxLength,
    language:
      typeof value.language === "string" && value.language.trim() ? value.language.trim() : DEFAULTS.language,
    dot: value.dot === true,
    projects: strings(value.projects),
    colors: strings(value.colors),
  }
}

export function due(count: number, config: Config): boolean {
  if (count <= 0) return false
  if (config.first && count === 1) return true
  return count % config.every === 0
}

const DOTS = ["🔴", "🟠", "🟡", "🟢", "🔵", "🟣", "🟤", "⚪"] as const

/** Directory basename, or the configured short label for that directory. */
export function projectLabel(directory: string, projects: Record<string, string>): string {
  const base = directory.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? ""
  return projects[base] || base
}

/** Explicit color for the label, else a stable one from the palette. */
export function dotFor(label: string, colors: Record<string, string> = {}): string {
  if (colors[label]) return colors[label]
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
