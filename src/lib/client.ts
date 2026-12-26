import { PARTIALLY_INTEGRATION } from "./constants"
import { PartiallyOptions, resolveBaseUrl } from "./options"
import { OrderMeta } from "./order-meta"
import {
  GatewayPurchase,
  GatewayPurchaseInput,
  PartiallyPlanDetails,
  PartiallyWebhook,
} from "./types"

const REQUEST_TIMEOUT_MS = 20_000

export class PartiallyApiError extends Error {
  constructor(
    message: string,
    /** Unset when Partial.ly couldn't be reached, so the outcome is unknown. */
    readonly status?: number,
    /** Set when a Smart Rule hid Partial.ly for this cart. The message is meant for shoppers. */
    readonly isUnavailable = false
  ) {
    super(message)
    this.name = "PartiallyApiError"
  }
}

type ErrorBody = {
  message?: unknown
  error?: unknown
  errors?: unknown
  available?: unknown
}

const getErrorMessage = (body: ErrorBody | null, status: number) => {
  const details = Array.isArray(body?.errors)
    ? body.errors.filter((error) => typeof error === "string").join(", ")
    : ""
  const message = [body?.message, body?.error].find(
    (value): value is string => typeof value === "string" && !!value
  )

  return (
    [message, details].filter(Boolean).join(": ") ||
    `Partial.ly responded with status ${status}`
  )
}

export class PartiallyClient {
  readonly baseUrl: string
  private readonly options: PartiallyOptions

  constructor(options: PartiallyOptions) {
    this.options = options
    this.baseUrl = resolveBaseUrl(options)
  }

  async createGatewayPurchase(
    input: GatewayPurchaseInput
  ): Promise<GatewayPurchase> {
    const { gateway_purchase_url: purchaseUrl } = await this.request<{
      gateway_purchase_url?: string
    }>("POST", "/api/v1/gateway_purchase_url", {
      payment_plan: {
        ...input,
        integration: PARTIALLY_INTEGRATION,
        // A fallback, rather than `offer_id`, lets Smart Rules pick another offer.
        fallback_offer_id: this.options.offer_id,
      },
    })

    // The response has no plan ID of its own.
    const planId = purchaseUrl?.match(/\/gateway\/purchase\/([\w-]+)/)?.[1]

    if (!purchaseUrl || !planId) {
      throw new PartiallyApiError("Partial.ly didn't return a checkout URL")
    }

    return { plan_id: planId, purchase_url: purchaseUrl }
  }

  async getPlan(planId: string): Promise<PartiallyPlanDetails> {
    const details = await this.request<
      Partial<PartiallyPlanDetails> & Pick<PartiallyPlanDetails, "payment_plan">
    >("GET", `/api/payment_plan/${encodeURIComponent(planId)}`)

    return {
      payment_plan: details.payment_plan,
      payments: details.payments ?? [],
      refunds: details.refunds ?? [],
      installments: details.installments ?? [],
      payment_schedule: details.payment_schedule ?? null,
    }
  }

  async cancelPlan(planId: string): Promise<void> {
    await this.request(
      "PUT",
      `/api/payment_plan/cancel/${encodeURIComponent(planId)}`
    )
  }

  /** Partial.ly keeps the plan's other meta. */
  async updatePlanMeta(planId: string, meta: OrderMeta): Promise<void> {
    await this.request(
      "PUT",
      `/api/payment_plan/${encodeURIComponent(planId)}`,
      { meta }
    )
  }

  /** Partial.ly only deletes plans that are still in checkout. */
  async deletePlan(planId: string): Promise<void> {
    await this.request(
      "DELETE",
      `/api/payment_plan/${encodeURIComponent(planId)}`
    )
  }

  async refundPayment(input: {
    payment_id: string
    amount: number
    notes: string
  }): Promise<void> {
    await this.request("POST", "/api/refund", {
      ...input,
      reason: "requested_by_customer",
    })
  }

  async listWebhooks(): Promise<PartiallyWebhook[]> {
    return await this.request("GET", "/api/webhook")
  }

  async createWebhook(
    input: Pick<PartiallyWebhook, "url" | "event">
  ): Promise<void> {
    await this.request("POST", "/api/webhook", input)
  }

  async activateWebhook(webhookId: string): Promise<void> {
    await this.request("PUT", `/api/webhook/${encodeURIComponent(webhookId)}`, {
      active: true,
    })
  }

  private async request<T>(
    method: "GET" | "POST" | "PUT" | "DELETE",
    path: string,
    body?: Record<string, unknown>
  ): Promise<T> {
    let response: Response

    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.options.api_key}`,
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch (error) {
      throw new PartiallyApiError(
        `Couldn't reach Partial.ly: ${
          error instanceof Error ? error.message : String(error)
        }`
      )
    }

    const json = await response.json().catch(() => null)

    if (!response.ok) {
      throw new PartiallyApiError(
        getErrorMessage(json, response.status),
        response.status,
        response.status === 422 && json?.available === false
      )
    }

    return json as T
  }
}
