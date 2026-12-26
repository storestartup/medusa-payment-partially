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

export type PartiallyPaymentStatus =
  | "paid"
  | "pending"
  | "processing"
  | "failed"
  | "requires_action"
  | "requires_payment_method"

/** Partial.ly passes on the status of the Stripe refund. */
export type PartiallyRefundStatus =
  | "succeeded"
  | "pending"
  | "requires_action"
  | "failed"
  | "canceled"

/** The events that Partial.ly can send to a merchant's webhooks. */
export type PartiallyWebhookEvent =
  | "plan_opened"
  | "plan_pending_payment_confirmation"
  | "plan_paid"
  | "plan_defaulted"
  | "plan_canceled"
  | "plan_amended"
  | "payment_succeeded"
  | "payment_failed"
  | "refund_created"
  | "installment_upcoming"
  | "installment_rescheduled"
  | "dispute_created"
  | "dispute_closed"
  | "checkout_abandoned"
  | "checkout_plan_deleted"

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
  meta?: Record<string, unknown> | null
  /** The plan's page in the merchant portal. */
  portal_url?: string
}

export type PartiallyPayment = {
  id: string
  status: PartiallyPaymentStatus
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
  status: PartiallyRefundStatus | null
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
  /** `*` stands for every event. */
  event: PartiallyWebhookEvent | "*"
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
