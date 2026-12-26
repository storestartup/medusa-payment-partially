import { PartiallyWebhook, PartiallyWebhookEvent } from "./types"

/** The Partial.ly events that can change an order in Medusa. */
export const WEBHOOK_EVENTS: PartiallyWebhookEvent[] = [
  "plan_opened",
  "payment_succeeded",
  "plan_paid",
  "plan_canceled",
]

export type WebhookStatus = {
  /**
   * `local` means that Partial.ly can't reach this server, because `backend_url` is only valid on
   * this computer.
   */
  status: "connected" | "missing" | "local"
  url: string
}

const trimSlash = (url: string) => url.replace(/\/+$/, "")

export const getWebhookUrl = (backendUrl: string) =>
  `${trimSlash(backendUrl)}/hooks/partially`

export const isLocalUrl = (url: string) => {
  const { hostname } = new URL(url)

  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname.startsWith("127.") ||
    hostname === "[::1]"
  )
}

/** What has to change in Partial.ly for every event to reach `url`. Other webhooks are left alone. */
export const getWebhookChanges = (webhooks: PartiallyWebhook[], url: string) => {
  const own = webhooks.filter((webhook) => trimSlash(webhook.url) === url)
  const covers = (event: PartiallyWebhookEvent) => (webhook: PartiallyWebhook) =>
    webhook.event === event || webhook.event === "*"
  const unsent = WEBHOOK_EVENTS.filter(
    (event) => !own.some((webhook) => webhook.active && covers(event)(webhook))
  )
  const create: PartiallyWebhookEvent[] = []
  const activate = new Set<string>()

  for (const event of unsent) {
    // Partial.ly turns a webhook off after too many failed deliveries.
    const inactive = own.find(covers(event))

    if (inactive) {
      activate.add(inactive.id)
    } else {
      create.push(event)
    }
  }

  return { create, activate: [...activate] }
}
