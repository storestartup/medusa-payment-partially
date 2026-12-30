import { Logger } from "@medusajs/framework/types"
import { MedusaError } from "@medusajs/framework/utils"
import { signPartiallyPayload } from "../../../lib/signature"
import PartiallyProviderService from "../service"

const options = {
  api_key: "key",
  offer_id: "offer",
  backend_url: "https://api.example.com",
  allowed_return_origins: ["https://shop.example.com"],
}

const logger = {
  debug: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
} as unknown as Logger

const provider = new PartiallyProviderService({ logger }, options)
const fetchMock = jest.fn()

const data = {
  session_id: "payses_1",
  partially_payment_plan_id: "plan_1",
}

const respond = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(Response.json(body, { status }))

const respondWithPlan = (
  plan: Record<string, unknown> = {},
  rest: Record<string, unknown> = {}
) =>
  respond(200, {
    payment_plan: {
      id: "plan_1",
      status: "open",
      amount: 110,
      amount_paid: 50,
      currency: "USD",
      integration: "medusa",
      integration_id: "payses_1",
      ...plan,
    },
    payments: [
      { id: "pay_1", status: "paid", amount: 30, customer_fee_amount: 0, paid_at: "2026-01-01" },
      { id: "pay_2", status: "paid", amount: 20, customer_fee_amount: 0, paid_at: "2026-02-01" },
    ],
    refunds: [],
    ...rest,
  })

const requests = () =>
  fetchMock.mock.calls.map(([url, { method, body }]) => ({
    request: `${method} ${new URL(url).pathname}`,
    ...(body && { body: JSON.parse(body) }),
  }))

beforeEach(() => {
  fetchMock.mockReset()
  global.fetch = fetchMock
})

describe("initiatePayment", () => {
  it("ignores plan data sent by the storefront", async () => {
    const result = await provider.initiatePayment({
      amount: 100,
      currency_code: "usd",
      data: { ...data, partially_payment_plan_id: "someone_elses_plan" },
    })

    expect(result).toMatchObject({
      status: "pending",
      data: { session_id: "payses_1", partially_payment_plan_id: null },
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe("authorizePayment", () => {
  it("stays pending without a plan", async () => {
    const result = await provider.authorizePayment({ data: { session_id: "payses_1" } })
    expect(result.status).toBe("pending")
  })

  it.each([
    ["open", "authorized"],
    ["paid", "authorized"],
    ["pending_payment_confirmation", "pending"],
    ["canceled", "canceled"],
  ])("maps a plan that is %s to %s", async (status, expected) => {
    respondWithPlan({ status })
    const result = await provider.authorizePayment({ data })
    expect(result.status).toBe(expected)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  describe("while the plan is still in checkout", () => {
    beforeEach(() => jest.useFakeTimers())
    afterEach(() => jest.useRealTimers())

    it("waits for the plan to open", async () => {
      respondWithPlan({ status: "checkout" })
      respondWithPlan({ status: "checkout" })
      respondWithPlan({ status: "open" })

      const result = provider.authorizePayment({ data })
      await jest.advanceTimersByTimeAsync(2_000)

      await expect(result).resolves.toMatchObject({ status: "authorized" })
    })

    it("stays pending when the plan doesn't open in time", async () => {
      for (let i = 0; i < 20; i++) {
        respondWithPlan({ status: "checkout" })
      }

      const result = provider.authorizePayment({ data })
      await jest.advanceTimersByTimeAsync(10_000)

      await expect(result).resolves.toMatchObject({ status: "pending" })
      expect(fetchMock).toHaveBeenCalledTimes(11)
    })
  })

  it("rejects a plan made for another session", async () => {
    respondWithPlan({ integration_id: "payses_2" })
    await expect(provider.authorizePayment({ data })).rejects.toThrow("doesn't belong")
  })
})

describe("deletePayment", () => {
  it("deletes a plan that is still in checkout", async () => {
    respond(200, {})
    await provider.deletePayment({ data })
    expect(requests()).toEqual([{ request: "DELETE /api/payment_plan/plan_1" }])
  })

  it("accepts a plan that is already gone", async () => {
    respond(404, { message: "not found" })
    await expect(provider.deletePayment({ data })).resolves.toBeDefined()
  })

  it("refuses when the customer already opened the plan", async () => {
    respond(400, { message: "not in checkout" })
    respondWithPlan()

    await expect(provider.deletePayment({ data })).rejects.toMatchObject({
      code: MedusaError.Codes.PAYMENT_SESSION_ALREADY_PAID,
    })
  })

  it("refuses while a bank debit is clearing", async () => {
    respond(400, { message: "has payments" })
    respondWithPlan({ status: "pending" }, { payments: [{ id: "p", status: "pending", amount: 30 }] })

    await expect(provider.deletePayment({ data })).rejects.toMatchObject({
      code: MedusaError.Codes.PAYMENT_SESSION_ALREADY_PAID,
    })
  })

  it("cancels a plan whose down payment failed", async () => {
    respond(400, { message: "has payments" })
    respondWithPlan({ status: "pending" }, { payments: [{ id: "p", status: "failed", amount: 30 }] })
    respond(200, {})

    await provider.deletePayment({ data })
    expect(requests().at(-1)).toEqual({ request: "PUT /api/payment_plan/cancel/plan_1" })
  })
})

describe("capturePayment", () => {
  it("refuses captures that don't come from the sync", async () => {
    await expect(provider.capturePayment({ data })).rejects.toThrow("captured automatically")
  })

  it("refuses to capture more than was collected", async () => {
    respondWithPlan()
    await expect(
      provider.capturePayment({ data: { ...data, captured_amount: 30, pending_capture_amount: 21 } })
    ).rejects.toThrow("hasn't collected")
  })

  it("records a collected installment", async () => {
    respondWithPlan()
    const result = await provider.capturePayment({
      data: { ...data, captured_amount: 30, pending_capture_amount: 20 },
    })
    expect(result.data).toMatchObject({ captured_amount: 50, pending_capture_amount: null })
  })
})

describe("refundPayment", () => {
  it("spreads a refund over payments, newest first", async () => {
    respondWithPlan()
    respond(200, {})
    respond(200, {})

    const result = await provider.refundPayment({
      data,
      amount: 25,
      context: { idempotency_key: "ref_1" },
    })

    expect(requests().slice(1).map(({ body }) => body)).toMatchObject([
      { payment_id: "pay_2", amount: 20, notes: "Refunded from Medusa (ref_1)" },
      { payment_id: "pay_1", amount: 5 },
    ])
    expect(result.data).toMatchObject({ refunded_amount: 25 })
  })

  it("only refunds the rest after an attempt that failed halfway", async () => {
    respondWithPlan({}, {
      refunds: [{ id: "r", payment_id: "pay_2", amount: 20, status: "succeeded", notes: "Refunded from Medusa (ref_1)" }],
    })
    respond(200, {})

    await provider.refundPayment({ data, amount: 25 })
    expect(requests().slice(1).map(({ body }) => body)).toMatchObject([
      { payment_id: "pay_1", amount: 5 },
    ])
  })

  it("doesn't refund anything when the full amount isn't available", async () => {
    respondWithPlan()
    await expect(provider.refundPayment({ data, amount: 51 })).rejects.toThrow("Only 50")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("cancelPayment", () => {
  it("cancels the plan and returns what was collected", async () => {
    respondWithPlan()
    respond(200, {})
    respondWithPlan({ status: "canceled" })
    respond(200, {})
    respond(200, {})

    await provider.cancelPayment({ data })

    expect(requests().map(({ request }) => request)).toEqual([
      "GET /api/payment_plan/plan_1",
      "PUT /api/payment_plan/cancel/plan_1",
      "GET /api/payment_plan/plan_1",
      "POST /api/refund",
      "POST /api/refund",
    ])
  })
})

describe("plans and payments Partial.ly can't undo", () => {
  const solanaPayment = {
    payments: [
      { id: "pay_1", status: "paid", amount: 30, customer_fee_amount: 0, paid_at: "2026-01-01", processor: "stripe" },
      { id: "pay_2", status: "paid", amount: 20, customer_fee_amount: 0, paid_at: "2026-02-01", processor: "solana" },
    ],
  }

  it("refunds what was collected on a plan in collections, without canceling it", async () => {
    respondWithPlan({ status: "collections" })
    respondWithPlan({ status: "collections" })
    respond(200, {})
    respond(200, {})

    await provider.cancelPayment({ data })

    expect(requests().map(({ request }) => request)).toEqual([
      "GET /api/payment_plan/plan_1",
      "GET /api/payment_plan/plan_1",
      "POST /api/refund",
      "POST /api/refund",
    ])
    expect(logger.warn).toHaveBeenCalledWith(expect.stringContaining("collections"))
  })

  it("skips a cryptocurrency payment", async () => {
    respondWithPlan({}, solanaPayment)
    respond(200, {})

    await provider.refundPayment({ data, amount: 25 })
    expect(requests().slice(1).map(({ body }) => body)).toMatchObject([
      { payment_id: "pay_1", amount: 25 },
    ])
  })

  it("explains why a cryptocurrency payment can't be refunded", async () => {
    respondWithPlan({}, solanaPayment)

    await expect(provider.refundPayment({ data, amount: 50 })).rejects.toThrow("cryptocurrency")
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe("getWebhookActionAndData", () => {
  const notify = (payload: Record<string, unknown>, signature?: string) => {
    const rawData = JSON.stringify(payload)

    return provider.getWebhookActionAndData({
      data: payload,
      rawData,
      headers: {
        "partially-signature": signature ?? signPartiallyPayload(rawData, "key"),
      },
    })
  }

  const payload = {
    event: "gateway_checkout_complete",
    payment_plan: {
      id: "plan_1",
      status: "open",
      amount_paid: 30,
      integration: "medusa",
      integration_id: "payses_1",
    },
  }

  it("authorizes the session of a completed checkout", async () => {
    await expect(notify(payload)).resolves.toMatchObject({
      action: "authorized",
      data: { session_id: "payses_1" },
    })
  })

  it("rejects a bad signature", async () => {
    await expect(notify(payload, "0".repeat(64))).resolves.toEqual({ action: "failed" })
  })

  it.each([
    [{ ...payload, event: "other" }],
    [{ event: payload.event }],
    [{ ...payload, payment_plan: { ...payload.payment_plan, integration: "woocommerce" } }],
    [{ ...payload, payment_plan: { ...payload.payment_plan, status: "checkout" } }],
  ])("ignores a notification that isn't for it", async (other) => {
    await expect(notify(other)).resolves.toEqual({ action: "not_supported" })
  })
})
