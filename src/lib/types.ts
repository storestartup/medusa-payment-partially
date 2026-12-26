export type PartiallyPlanStatus =
  | "open"
  | "paid"
  | "late"
  | "defaulted"
  | "collections"
  | "collections_paid"
  | "pending"
  | "canceled"
  | "expired"
  | "checkout"
  | "paused"
  | "pending_payment_confirmation"
  | "archived"
  | "refunded"

export type PartiallyPlan = {
  id: string
  number: number | string | null
  status: PartiallyPlanStatus
  /** The plan total. Offers can add fees, so it can exceed the Medusa order total. */
  amount: number
  amount_paid: number
  amount_refunded?: number
  amount_pending?: number
  balance?: number
  currency: string
  integration: string | null
  integration_id: string | null
  /** The plan's page in the merchant portal. */
  portal_url?: string
}

export type PartiallyPayment = {
  id: string
  /** `paid`, `pending`, `processing`, `failed`, `requires_action`, or `requires_payment_method`. */
  status: string
  amount: number
  /** Such as `stripe` or `solana`. */
  processor?: string | null
  /** The part of `amount` that paid customer fees, which can't be refunded. */
  customer_fee_amount: number | null
  paid_at: string | null
  inserted_at: string | null
}

export type PartiallyRefund = {
  id: string
  payment_id: string
  amount: number
  status: string
  notes: string | null
}

export type PartiallyInstallment = {
  id: string
  scheduled: string
  amount: number
}

export type PartiallyPlanDetails = {
  payment_plan: PartiallyPlan
  payments: PartiallyPayment[]
  refunds: PartiallyRefund[]
  /** The whole active schedule, including installments that were already paid or attempted. */
  installments: PartiallyInstallment[]
  payment_schedule: { next_installment_id: string | null } | null
}

export type PartiallyWebhook = {
  id: string
  url: string
  /** An event such as `plan_paid`, or `*` for all of them. */
  event: string
  active: boolean
}

export type GatewayAmountLine = { name: string; amount: number }

export type GatewayItem = {
  name: string
  sku?: string
  price: number
  quantity: number
  total: number
  product_id?: string
  variant_id?: string
  image?: string
}

export type GatewayPurchaseInput = {
  integration_id: string
  amount: number
  subtotal: number
  currency: string
  customer: {
    first_name?: string
    last_name?: string
    email: string
    phone?: string
  }
  shipto_name?: string
  shipto_address?: string
  shipto_address2?: string
  shipto_city?: string
  shipto_state?: string
  shipto_postal_code?: string
  shipto_country?: string
  meta: {
    checkout_complete_url: string
    checkout_cancel_url: string
    checkout_notify_url: string
    items: GatewayItem[]
    shipping?: GatewayAmountLine
    tax?: GatewayAmountLine
    discount?: GatewayAmountLine
  }
}

export type GatewayPurchase = { plan_id: string; purchase_url: string }

/**
 * What the provider stores on payment sessions and payments. Session data is readable by the
 * storefront, so nothing secret belongs here.
 */
export type PartiallyPaymentData = {
  session_id?: string
  partially_payment_plan_id?: string | null
  partially_purchase_url?: string | null
  /** The total Medusa has recorded as captured. */
  captured_amount?: number
  /** The total Medusa has recorded as refunded. */
  refunded_amount?: number
  /** Set by the sync workflow right before it captures an installment. */
  pending_capture_amount?: number | null
}
