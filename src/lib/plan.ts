import { roundAmount, sumAmounts } from "./money"
import {
  PartiallyPayment,
  PartiallyPaymentStatus,
  PartiallyPlanDetails,
  PartiallyPlanStatus,
  PartiallyRefund,
} from "./types"

export type PlanState = "authorized" | "pending" | "canceled"

const PLAN_STATES: Record<PartiallyPlanStatus, PlanState> = {
  // The customer accepted the plan and its down payment, if any, was collected.
  open: "authorized",
  paid: "authorized",
  late: "authorized",
  defaulted: "authorized",
  collections: "authorized",
  collections_paid: "authorized",
  paused: "authorized",
  // Still in checkout, or waiting for a bank debit to clear.
  checkout: "pending",
  pending: "pending",
  pending_payment_confirmation: "pending",
  canceled: "canceled",
  expired: "canceled",
  archived: "canceled",
  refunded: "canceled",
}

// A status added to Partial.ly later must not place an order by accident.
export const getPlanState = (status: string): PlanState =>
  PLAN_STATES[status as PartiallyPlanStatus] ?? "pending"

const FINISHED_STATUSES: string[] = [
  "paid",
  "collections_paid",
  "canceled",
  "expired",
  "archived",
  "refunded",
]

/** Whether the plan can still charge the customer. */
export const canStillCharge = (status: string) =>
  !FINISHED_STATUSES.includes(status)

/**
 * Partial.ly never cancels plans with these statuses, so the merchant has to settle them there.
 * Other plans that can't be canceled right now, such as while a payment is clearing, can be later.
 */
const UNCANCELABLE_STATUSES = ["late", "collections"]

export const canCancelPlan = (status: string) =>
  canStillCharge(status) && !UNCANCELABLE_STATUSES.includes(status)

export const mustSettleInPartially = (status: string) =>
  UNCANCELABLE_STATUSES.includes(status)

const IN_FLIGHT_STATUSES: PartiallyPaymentStatus[] = ["paid", "pending", "processing"]

export const hasMoneyInFlight = (payments: PartiallyPayment[]) =>
  payments.some(({ status }) => IN_FLIGHT_STATUSES.includes(status))

const isCollected = ({ status }: PartiallyPayment) => status === "paid"

const isRefundEffective = ({ status }: PartiallyRefund) =>
  status !== "failed" && status !== "canceled"

/**
 * What the customer has paid towards the plan, before refunds. Late fees and similar customer fees
 * are left out, because they aren't part of what the order is worth.
 */
export const getCollectedAmount = ({
  payment_plan,
  payments,
}: Pick<PartiallyPlanDetails, "payment_plan" | "payments">) =>
  sumAmounts(
    payments
      .filter(isCollected)
      .map(({ amount, customer_fee_amount }) => amount - (customer_fee_amount ?? 0)),
    payment_plan.currency
  )

/**
 * What to capture in Medusa now. A plan fee can make the plan worth more than the order, so
 * captures stop at the order's payment amount.
 */
export const getCaptureDelta = ({
  collected,
  captured,
  paymentAmount,
  currency,
}: {
  collected: number
  captured: number
  paymentAmount: number
  currency: string
}) =>
  Math.max(roundAmount(Math.min(collected, paymentAmount) - captured, currency), 0)

const getPaymentTime = ({ paid_at, inserted_at }: PartiallyPayment) =>
  new Date(paid_at ?? inserted_at ?? 0).getTime()

/**
 * The payments worth showing to a merchant. Partial.ly also keeps checkout attempts that were never
 * finished, and attempts that failed before the customer paid another way.
 */
export const getVisiblePayments = (payments: PartiallyPayment[]) => {
  const lastPaid = Math.max(...payments.filter(isCollected).map(getPaymentTime))

  return payments.filter((payment) => {
    switch (payment.status) {
      case "requires_payment_method":
        return false
      case "failed":
      case "requires_action":
        return getPaymentTime(payment) > lastPaid
      default:
        return true
    }
  })
}

/**
 * The installments that are still due. Partial.ly keeps paid and failed ones in the schedule, and
 * points to the next one to collect.
 */
export const getRemainingInstallments = ({
  payment_plan,
  payment_schedule,
  installments,
}: Pick<
  PartiallyPlanDetails,
  "payment_plan" | "payment_schedule" | "installments"
>) => {
  const next = installments.find(
    ({ id }) => id === payment_schedule?.next_installment_id
  )

  // The pointer stays on the last installment once it's paid, or while its payment is clearing.
  if (!next || !canStillCharge(payment_plan.status) || payment_plan.balance === 0) {
    return []
  }

  return installments.filter(
    ({ scheduled }) => new Date(scheduled) >= new Date(next.scheduled)
  )
}

/** Partial.ly can't refund cryptocurrency payments. */
const canBeRefunded = (payment: PartiallyPayment) =>
  isCollected(payment) && payment.processor !== "solana"

export const hasNonRefundablePayments = (payments: PartiallyPayment[]) =>
  payments.some((payment) => isCollected(payment) && !canBeRefunded(payment))

export type RefundAllocation = { payment_id: string; amount: number }

const getRefundablePayments = ({
  payment_plan,
  payments,
  refunds,
}: PartiallyPlanDetails): RefundAllocation[] =>
  payments
    .filter(canBeRefunded)
    .sort((a, b) =>
      (b.paid_at ?? b.inserted_at ?? "").localeCompare(
        a.paid_at ?? a.inserted_at ?? ""
      )
    )
    .map(({ id, amount, customer_fee_amount }) => ({
      payment_id: id,
      amount: sumAmounts(
        [
          amount,
          -(customer_fee_amount ?? 0),
          ...refunds
            .filter((refund) => refund.payment_id === id)
            .filter(isRefundEffective)
            .map((refund) => -refund.amount),
        ],
        payment_plan.currency
      ),
    }))
    .filter(({ amount }) => amount > 0)

export const getRefundableAmount = (details: PartiallyPlanDetails) =>
  sumAmounts(
    getRefundablePayments(details).map(({ amount }) => amount),
    details.payment_plan.currency
  )

/** Partial.ly refunds single payments, so an amount is spread over them, newest first. */
export const allocateRefund = (
  details: PartiallyPlanDetails,
  amount: number
): RefundAllocation[] => {
  const { currency } = details.payment_plan
  const allocations: RefundAllocation[] = []
  let remaining = amount

  for (const payment of getRefundablePayments(details)) {
    if (remaining <= 0) {
      break
    }

    const portion = Math.min(remaining, payment.amount)
    allocations.push({ payment_id: payment.payment_id, amount: portion })
    remaining = roundAmount(remaining - portion, currency)
  }

  return allocations
}

export const MEDUSA_REFUND_NOTE = "Refunded from Medusa"

export const getMedusaRefundedAmount = ({
  payment_plan,
  refunds,
}: PartiallyPlanDetails) =>
  sumAmounts(
    refunds
      .filter(isRefundEffective)
      .filter(({ notes }) => notes?.startsWith(MEDUSA_REFUND_NOTE))
      .map(({ amount }) => amount),
    payment_plan.currency
  )
