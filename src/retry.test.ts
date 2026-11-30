import { expect, test } from "bun:test"
import { retry, transient } from "./retry"

const sleep = async () => {}

test("a transient failure is retried and the next answer wins", async () => {
  let calls = 0
  const value = await retry(
    async () => {
      calls++
      if (calls === 1) throw new Error("ServiceUnavailableError: No model specified and no supported model is available")
      return "title"
    },
    { sleep },
  )
  expect(value).toBe("title")
  expect(calls).toBe(2)
})

test("a real error is rethrown without retrying", async () => {
  let calls = 0
  const run = async () => {
    calls++
    throw new Error("InvalidRequestError: bad payload")
  }
  await expect(retry(run, { sleep })).rejects.toThrow("InvalidRequestError")
  expect(calls).toBe(1)
})

test("the last attempt rethrows the transient error", async () => {
  let calls = 0
  const run = async () => {
    calls++
    throw new Error("ServiceUnavailableError: still cold")
  }
  await expect(retry(run, { attempts: 3, sleep })).rejects.toThrow("still cold")
  expect(calls).toBe(3)
})

test("only the service-unavailable tag counts as transient", () => {
  expect(transient(new Error("ServiceUnavailableError: x"))).toBe(true)
  expect(transient(new Error("ProviderRequestError: x"))).toBe(false)
  expect(transient(undefined)).toBe(false)
})
