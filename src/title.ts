export interface Config {
  /** Rename after this many assistant replies. */
  every: number
  /** Also rename on the first reply, so the session is never left on a placeholder. */
  first: boolean
  /** Hard cap for the generated title. */
  maxLength: number
  /** Language for the generated title: a code (en, it) or a name. */
  language: string
  /** Short label for project directories, keyed by directory basename. */
  projects: Record<string, string>
}

export const DEFAULTS: Config = {
  every: 10,
  first: true,
  maxLength: 40,
  language: "en",
  projects: {},
}

export function parseConfig(raw: unknown): Config {
  const value = (raw ?? {}) as Partial<Config>
  const every = Number.isFinite(value.every) && (value.every as number) > 0 ? Math.floor(value.every as number) : DEFAULTS.every
  const maxLength =
    Number.isFinite(value.maxLength) && (value.maxLength as number) > 0 ? Math.floor(value.maxLength as number) : DEFAULTS.maxLength
  const projects: Record<string, string> = {}
  if (value.projects && typeof value.projects === "object" && !Array.isArray(value.projects)) {
    for (const [key, label] of Object.entries(value.projects as Record<string, unknown>)) {
      if (key.trim() && typeof label === "string" && label.trim()) projects[key.trim()] = label.trim()
    }
  }
  return {
    every,
    first: typeof value.first === "boolean" ? value.first : DEFAULTS.first,
    maxLength,
    language:
      typeof value.language === "string" && value.language.trim() ? value.language.trim() : DEFAULTS.language,
    projects,
  }
}

export function due(count: number, config: Config): boolean {
  if (count <= 0) return false
  if (config.first && count === 1) return true
  return count % config.every === 0
}

/** Directory basename, or the configured short label for that directory. */
export function projectLabel(directory: string, projects: Record<string, string>): string {
  const base = directory.replace(/[\\/]+$/, "").split(/[\\/]/).pop() ?? ""
  return projects[base] || base
}

/**
 * Title with the `[label] ` project prefix, or null when it already carries
 * the right one (or is empty). A leading bracket naming another known project
 * label is replaced (the session moved between projects); any other bracket
 * is the user's own wording and stays, after the prefix.
 */
export function prefixedTitle(title: string, label: string, knownLabels: Iterable<string>): string | null {
  const prefix = `[${label}] `
  if (!title.trim() || title.startsWith(prefix)) return null
  const bracket = title.match(/^\[([^\]]*)\]\s+/)
  const rest = bracket && [...knownLabels, label].includes(bracket[1]) ? title.slice(bracket[0].length) : title
  return rest.trim() ? prefix + rest : null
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

const LANGUAGE_NAMES: Record<string, string> = { en: "English", it: "Italian" }

export function titlePrompt(maxLength: number, language: string): string {
  const name = LANGUAGE_NAMES[language] ?? language
  return [
    `Write a short ${name} title (at most ${maxLength} characters) for this conversation.`,
    'Reply with the title only: no quotes, no trailing period, no "Title:" prefix.',
  ].join(" ")
}

function texts(value: unknown, out: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) texts(item, out)
  } else if (value && typeof value === "object") {
    for (const [key, nested] of Object.entries(value)) {
      if (key === "text" && typeof nested === "string") out.push(nested)
      else texts(nested, out)
    }
  }
  return out
}

/**
 * The last user messages flattened to plain text, cut to 2000 characters.
 * The user's own prompts carry the intent; assistant replies only add noise
 * to that budget, so they are used only when no user message is shaped right.
 */
export function transcriptTail(messages: readonly unknown[]): string {
  const own = messages.filter((message) => (message as { type?: string }).type === "user")
  return texts((own.length ? own : messages).slice(-12)).join(" ").replace(/\s+/g, " ").slice(-2000)
}
