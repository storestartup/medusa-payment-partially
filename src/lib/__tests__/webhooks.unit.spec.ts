import { PartiallyWebhook } from "../types"
import { getWebhookChanges, getWebhookUrl, isLocalUrl } from "../webhooks"

const url = "https://api.example.com/hooks/partially"
const hook = (
  event: PartiallyWebhook["event"],
  overrides: Partial<PartiallyWebhook> = {}
): PartiallyWebhook => ({
  id: event,
  event,
  url,
  active: true,
  ...overrides,
})

describe("getWebhookChanges", () => {
  it("creates every webhook in a new account", () => {
    expect(getWebhookChanges([], url)).toEqual({
      create: ["plan_opened", "payment_succeeded", "plan_paid", "plan_canceled"],
      activate: [],
    })
  })

  it("keeps the webhooks a merchant added by hand", () => {
    const manual = [
      hook("plan_opened", { url: `${url}/` }),
      hook("payment_succeeded"),
    ]
    expect(getWebhookChanges(manual, url).create).toEqual([
      "plan_paid",
      "plan_canceled",
    ])
    expect(getWebhookChanges([hook("*")], url)).toEqual({ create: [], activate: [] })
  })

  it("ignores webhooks for other servers", () => {
    const other = hook("*", { url: "https://old.example.com/hooks/partially" })
    expect(getWebhookChanges([other], url).create).toHaveLength(4)
  })

  it("turns inactive webhooks back on instead of adding more", () => {
    expect(getWebhookChanges([hook("*", { active: false })], url)).toEqual({
      create: [],
      activate: ["*"],
    })
    expect(
      getWebhookChanges([hook("*", { active: false }), hook("plan_paid")], url)
    ).toEqual({ create: [], activate: ["*"] })
  })
})

it("builds the webhook URL and recognizes local addresses", () => {
  expect(getWebhookUrl("https://api.example.com/")).toBe(url)
  expect(isLocalUrl("http://localhost:9000")).toBe(true)
  expect(isLocalUrl("http://127.0.0.1:9000")).toBe(true)
  expect(isLocalUrl("http://[::1]:9000")).toBe(true)
  expect(isLocalUrl(url)).toBe(false)
})
