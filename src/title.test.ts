import { expect, test } from "bun:test"
import { DEFAULTS, cleanTitle, due, parseConfig, prefixedTitle, projectLabel, titlePrompt, transcriptTail } from "./title"

test("missing or broken config falls back to the defaults", () => {
  expect(parseConfig(null)).toEqual(DEFAULTS)
  expect(parseConfig({ every: 0, maxLength: -3 })).toEqual(DEFAULTS)
})

test("a partial config keeps the other defaults", () => {
  expect(parseConfig({ every: 4 })).toEqual({ ...DEFAULTS, every: 4 })
})

test("the title language defaults to English and can be changed", () => {
  expect(parseConfig({}).language).toBe("en")
  expect(parseConfig({ language: "it" }).language).toBe("it")
  expect(parseConfig({ language: "  " }).language).toBe("en")
})

test("the first reply renames only when first is on", () => {
  expect(due(1, DEFAULTS)).toBe(true)
  expect(due(1, { ...DEFAULTS, first: false })).toBe(false)
})

test("later renames land on every N replies", () => {
  expect(due(9, DEFAULTS)).toBe(false)
  expect(due(10, DEFAULTS)).toBe(true)
  expect(due(20, { ...DEFAULTS, first: false })).toBe(true)
  expect(due(0, DEFAULTS)).toBe(false)
})

test("the title is cleaned and capped", () => {
  expect(cleanTitle('Title: "Fixing the footer slot."', 40)).toBe("Fixing the footer slot")
  expect(cleanTitle("  a   very   long   title   that   overflows  ", 10)).toBe("a very lon")
  expect(cleanTitle('""', 40)).toBe("")
})

test("the project label is the directory name or the configured short one", () => {
  expect(projectLabel("/home/leonardo/work/winliveaistudio", {})).toBe("winliveaistudio")
  expect(projectLabel("/home/leonardo/work/winliveaistudio/", { winliveaistudio: "Studio" })).toBe("Studio")
  expect(projectLabel("/home/leonardo/work/opencode", { winliveaistudio: "Studio" })).toBe("opencode")
})

test("projects are parsed as directory-to-label strings", () => {
  const parsed = parseConfig({ projects: { winliveaistudio: " Studio ", bad: 3, "": "x" } })
  expect(parsed.projects).toEqual({ winliveaistudio: "Studio" })
})

test("the title prompt asks for a bare title in the configured language", () => {
  expect(titlePrompt(40, "it")).toContain("Italian title (at most 40 characters)")
  expect(titlePrompt(12, "en")).toContain("no \"Title:\" prefix")
})

test("the transcript tail keeps only the last user texts, flattened and capped", () => {
  const messages = [
    { type: "user", parts: [{ type: "text", text: "fix the  footer" }] },
    { type: "assistant", parts: [{ type: "text", text: "assistant noise" }] },
    { type: "user", parts: [{ type: "text", text: "please" }] },
  ]
  expect(transcriptTail(messages)).toBe("fix the footer please")
  expect(transcriptTail([])).toBe("")
  expect(transcriptTail(messages).length).toBeLessThanOrEqual(2000)
})

test("prefixedTitle adds the project label to a manual title", () => {
  expect(prefixedTitle("Blocco email e preset", "STUDIO", ["STUDIO", "DDM"])).toBe("[STUDIO] Blocco email e preset")
  expect(prefixedTitle("[STUDIO] Already labelled", "STUDIO", ["STUDIO"])).toBeNull()
  expect(prefixedTitle("", "STUDIO", [])).toBeNull()
  expect(prefixedTitle("   ", "STUDIO", [])).toBeNull()
})

test("prefixedTitle replaces a stale known label but keeps the user's own brackets", () => {
  expect(prefixedTitle("[DDM] Moved session", "STUDIO", ["STUDIO", "DDM"])).toBe("[STUDIO] Moved session")
  expect(prefixedTitle("[TODO] Fix the footer", "STUDIO", ["STUDIO"])).toBe("[STUDIO] [TODO] Fix the footer")
})
