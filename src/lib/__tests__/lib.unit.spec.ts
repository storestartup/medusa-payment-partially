import { buildGatewayPurchase, PartiallyCart } from "../cart"
import { roundAmount } from "../money"
import { isAllowedReturnUrl, validatePartiallyOptions } from "../options"
import {
  allocateRefund,
  canCancelPlan,
  getCaptureDelta,
  getCollectedAmount,
  getPlanState,
  getRefundableAmount,
} from "../plan"
import { isValidPartiallySignature, signPartiallyPayload } from "../signature"
import { PartiallyPlanDetails } from "../types"

const details = (
  overrides: Partial<PartiallyPlanDetails> = {}
): PartiallyPlanDetails => ({
  payment_plan: {
    id: "plan",
    number: 1,
    status: "open",
    amount: 110,
    amount_paid: 60,
    currency: "USD",
    integration: "medusa",
    integration_id: "payses_1",
  },
  payments: [
    { id: "old", status: "paid", amount: 40, customer_fee_amount: 0, paid_at: "2026-01-01", inserted_at: null },
    { id: "new", status: "paid", amount: 25, customer_fee_amount: 5, paid_at: "2026-02-01", inserted_at: null },
    { id: "failed", status: "failed", amount: 20, customer_fee_amount: 0, paid_at: null, inserted_at: "2026-03-01" },
  ],
  refunds: [],
  installments: [],
  payment_schedule: null,
  ...overrides,
})

describe("plan amounts", () => {
  it("only counts paid payments, without customer fees", () => {
    expect(getCollectedAmount(details())).toBe(60)
  })

  it.each([
    { collected: 25, captured: 0, expected: 25 },
    { collected: 50, captured: 25, expected: 25 },
    { collected: 50, captured: 50, expected: 0 },
    // A plan fee makes the plan worth 110 for an order of 100.
    { collected: 110, captured: 75, expected: 25 },
    { collected: 110, captured: 100, expected: 0 },
    { collected: 20, captured: 50, expected: 0 },
    { collected: 0.3, captured: 0.1, expected: 0.2 },
  ])(
    "captures $expected when $collected is collected and $captured captured",
    ({ collected, captured, expected }) => {
      expect(
        getCaptureDelta({ collected, captured, paymentAmount: 100, currency: "usd" })
      ).toBe(expected)
    }
  )

  it("stops at the order total when a fee makes the plan worth more", () => {
    expect(
      getCaptureDelta({ collected: 20.2, captured: 5.05, paymentAmount: 20, currency: "eur" })
    ).toBe(14.95)
  })

  it("rounds by currency", () => {
    expect(roundAmount(1.005, "usd")).toBe(1.01)
    expect(roundAmount(10.6, "jpy")).toBe(11)
    expect(roundAmount(-1.234, "usd")).toBe(-1.23)
  })

  it("refunds the newest payments first and skips customer fees", () => {
    expect(allocateRefund(details(), 30)).toEqual([
      { payment_id: "new", amount: 20 },
      { payment_id: "old", amount: 10 },
    ])
  })

  it("leaves out what was already refunded, unless that refund failed", () => {
    const refunded = details({
      refunds: [
        { id: "1", payment_id: "new", amount: 20, status: "succeeded", notes: null },
        { id: "2", payment_id: "old", amount: 40, status: "failed", notes: null },
      ],
    })

    expect(getRefundableAmount(refunded)).toBe(40)
    expect(allocateRefund(refunded, 5)).toEqual([{ payment_id: "old", amount: 5 }])
  })

  it("never refunds cryptocurrency payments", () => {
    const plan = details()
    const [old, latest] = plan.payments
    const mixed = details({
      payments: [
        { ...old, processor: "stripe" },
        { ...latest, processor: "solana" },
      ],
    })

    expect(getCollectedAmount(mixed)).toBe(60)
    expect(getRefundableAmount(mixed)).toBe(40)
    expect(allocateRefund(mixed, 30)).toEqual([{ payment_id: "old", amount: 30 }])
  })

  it.each([
    ["open", true],
    ["defaulted", true],
    ["pending_payment_confirmation", true],
    ["collections", false],
    ["late", false],
    ["paid", false],
    ["canceled", false],
  ])("knows whether to cancel a plan that is %s", (status, expected) => {
    expect(canCancelPlan(status)).toBe(expected)
  })

  it("never treats an unknown status as authorized", () => {
    expect(getPlanState("open")).toBe("authorized")
    expect(getPlanState("checkout")).toBe("pending")
    expect(getPlanState("something_new")).toBe("pending")
  })
})

describe("signature", () => {
  const body = '{"event":"plan_opened"}'

  it("accepts Partial.ly's signature and nothing else", () => {
    const signature = signPartiallyPayload(body, "key")

    expect(isValidPartiallySignature(body, signature, "key")).toBe(true)
    expect(isValidPartiallySignature(Buffer.from(body), signature, "key")).toBe(true)
    expect(isValidPartiallySignature(`${body} `, signature, "key")).toBe(false)
    expect(isValidPartiallySignature(body, signature, "other")).toBe(false)
    expect(isValidPartiallySignature(body, undefined, "key")).toBe(false)
    expect(isValidPartiallySignature(body, "", "key")).toBe(false)
    expect(isValidPartiallySignature(undefined, signature, "key")).toBe(false)
  })
})

describe("options", () => {
  const options = {
    api_key: "key",
    offer_id: "offer",
    backend_url: "https://api.example.com",
    allowed_return_origins: ["https://shop.example.com"],
  }

  it("requires what checkout can't work without", () => {
    expect(() => validatePartiallyOptions(options)).not.toThrow()

    for (const key of Object.keys(options)) {
      expect(() =>
        validatePartiallyOptions({ ...options, [key]: undefined })
      ).toThrow(key)
    }
  })

  it.each([
    ["https://shop.example.com/api/return?cart_id=1", true],
    ["https://shop.example.com.evil.com/", false],
    ["https://shop.example.com@evil.com/", false],
    ["http://shop.example.com/", false],
    ["javascript:alert(1)", false],
    ["/relative", false],
  ])("return URL %s allowed: %s", (url, allowed) => {
    expect(isAllowedReturnUrl(url, options.allowed_return_origins)).toBe(allowed)
  })
})

describe("buildGatewayPurchase", () => {
  const cart: PartiallyCart = {
    id: "cart_1",
    email: "jane@example.com",
    currency_code: "usd",
    total: 104.5,
    tax_total: 9.5,
    shipping_subtotal: 10,
    discount_subtotal: 10,
    credit_line_total: 5,
    shipping_address: {
      first_name: "Jane",
      last_name: "Doe",
      address_1: "1 Main St",
      city: "Austin",
      province: "TX",
      postal_code: "78701",
      country_code: "us",
    },
    billing_address: { first_name: "Janet", last_name: "Doe", phone: "555" },
    shipping_methods: [{ name: "Standard" }],
    items: [
      { title: "M", product_title: "Shirt", variant_title: "M", variant_sku: "S-M", product_id: "prod", variant_id: "variant", thumbnail: null, quantity: 2, subtotal: 100 },
    ],
  }
  const urls = {
    session_id: "payses_1",
    success_url: "https://shop.example.com/ok",
    cancel_url: "https://shop.example.com/cancel",
    notify_url: "https://api.example.com/hooks/payment/partially_partially",
  }

  it("adds up to the cart total the way Partial.ly computes it", () => {
    const { amount, subtotal, meta } = buildGatewayPurchase(cart, urls)

    expect(amount).toBe(104.5)
    expect(subtotal).toBe(100)
    expect(
      subtotal + meta.shipping!.amount + meta.tax!.amount - meta.discount!.amount
    ).toBe(amount)
  })

  it("sends the customer, address, and items", () => {
    expect(buildGatewayPurchase(cart, urls)).toMatchObject({
      integration_id: "payses_1",
      currency: "USD",
      customer: { first_name: "Janet", email: "jane@example.com", phone: "555" },
      shipto_name: "Jane Doe",
      shipto_state: "TX",
      shipto_country: "US",
      meta: {
        items: [
          { name: "Shirt - M", sku: "S-M", price: 50, quantity: 2, total: 100, product_id: "prod", variant_id: "variant" },
        ],
        shipping: { name: "Standard", amount: 10 },
      },
    })
  })
})
