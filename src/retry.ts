/**
 * `generate.text` without a model resolves against the server's global config
 * location, whose model catalog is still empty for a moment after a restart.
 * The first call then answers 503 ServiceUnavailableError; a later attempt
 * finds the catalog ready.
 */
export function transient(error: unknown): boolean {
  return String(error).includes("ServiceUnavailableError")
}

export interface RetryOptions {
  attempts?: number
  delay?: number
  sleep?: (ms: number) => Promise<void>
}

export async function retry<T>(run: () => Promise<T>, options: RetryOptions = {}): Promise<T> {
  const attempts = options.attempts ?? 4
  const delay = options.delay ?? 1500
  const sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  for (let attempt = 1; ; attempt++) {
    try {
      return await run()
    } catch (error) {
      if (attempt >= attempts || !transient(error)) throw error
      await sleep(delay)
    }
  }
}
