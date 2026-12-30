import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { BigNumberInput } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { toMedusaError } from "../../../../../lib/errors"
import { resolvePartially } from "../../../../../lib/module"
import { sumAmounts, toAmount } from "../../../../../lib/money"
import { retrieveOrderPlan } from "../../../../../lib/order-plan"
import {
  canCancelPlan,
  getCaptureDelta,
  getCollectedAmount,
  getRefundableAmount,
  getRemainingInstallments,
  getVisiblePayments,
} from "../../../../../lib/plan"
import { PartiallyPlanDetails } from "../../../../../lib/types"

type OrderPayment = {
  id: string
  amount: BigNumberInput
  currency_code: string
  canceled_at?: string | Date | null
  captures?: ({ amount: BigNumberInput } | null)[] | null
  refunds?: ({ amount: BigNumberInput } | null)[] | null
}

/** Compares what Partial.ly has collected with what Medusa has recorded. */
const getPaymentState = (
  details: PartiallyPlanDetails,
  payment?: OrderPayment
) => {
  if (!payment || payment.canceled_at) {
    return { uncaptured: 0, refund: null }
  }

  const { currency_code: currency } = payment
  const total = (entries: OrderPayment["captures"]) =>
    sumAmounts(
      (entries ?? []).map((entry) => toAmount(entry?.amount ?? 0, currency)),
      currency
    )
  const captured = total(payment.captures)
  const refundable = sumAmounts([captured, -total(payment.refunds)], currency)

  return {
    uncaptured: getCaptureDelta({
      collected: getCollectedAmount(details),
      captured,
      paymentAmount: toAmount(payment.amount, currency),
      currency,
    }),
    // Medusa only refunds what it has captured, and Partial.ly only what it can still return.
    refund: {
      payment_id: payment.id,
      amount: Math.max(Math.min(refundable, getRefundableAmount(details)), 0),
    },
  }
}

const toPlanResponse = (
  details: PartiallyPlanDetails,
  payment?: OrderPayment
) => {
  const { payment_plan: plan, payments } = details

  return {
    id: plan.id,
    number: plan.number,
    status: plan.status,
    currency_code: plan.currency.toLowerCase(),
    amount: plan.amount,
    amount_paid: getCollectedAmount(details),
    amount_refunded: plan.amount_refunded ?? 0,
    balance: plan.balance ?? null,
    portal_url: plan.portal_url ?? null,
    can_cancel: canCancelPlan(plan.status),
    ...getPaymentState(details, payment),
    payments: getVisiblePayments(payments).map(({ id, status, amount, paid_at, inserted_at }) => ({
      id,
      status,
      amount,
      date: paid_at ?? inserted_at,
    })),
    installments: getRemainingInstallments(details).map(
      ({ id, scheduled, amount }) => ({ id, amount, date: scheduled })
    ),
  }
}

export type PartiallyPlanResponse = {
  partially_plan: ReturnType<typeof toPlanResponse> | null
}

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<PartiallyPlanResponse>
) {
  const plan = await retrieveOrderPlan(req.scope, req.params.id)

  if (!plan) {
    res.json({ partially_plan: null })
    return
  }

  try {
    const details = await resolvePartially(req.scope).retrievePlan(plan.plan_id)
    const { data: orderPayments } = await req.scope
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "payment",
        fields: [
          "id",
          "amount",
          "currency_code",
          "canceled_at",
          "captures.amount",
          "refunds.amount",
        ],
        filters: { payment_session_id: plan.session_id },
      })

    res.json({
      partially_plan: toPlanResponse(
        details,
        orderPayments[0] as unknown as OrderPayment | undefined
      ),
    })
  } catch (error) {
    throw toMedusaError(error, "Couldn't retrieve the Partial.ly plan")
  }
}
