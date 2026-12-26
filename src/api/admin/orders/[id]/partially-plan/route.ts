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
  getCollectedAmount,
  getRefundableAmount,
  getRemainingInstallments,
} from "../../../../../lib/plan"
import { PartiallyPlanDetails } from "../../../../../lib/types"

type RefundablePayment = {
  id: string
  currency_code: string
  canceled_at?: string | Date | null
  captures?: ({ amount: BigNumberInput } | null)[] | null
  refunds?: ({ amount: BigNumberInput } | null)[] | null
}

/** Medusa only refunds what it has captured, and Partial.ly only what it can still return. */
const getRefund = (
  details: PartiallyPlanDetails,
  payment?: RefundablePayment
) => {
  if (!payment || payment.canceled_at) {
    return null
  }

  const { currency_code: currency } = payment
  const amounts = (entries: RefundablePayment["captures"]) =>
    (entries ?? []).map((entry) => toAmount(entry?.amount ?? 0, currency))
  const captured = sumAmounts(
    [
      ...amounts(payment.captures),
      ...amounts(payment.refunds).map((amount) => -amount),
    ],
    currency
  )

  return {
    payment_id: payment.id,
    amount: Math.max(Math.min(captured, getRefundableAmount(details)), 0),
  }
}

const toPlanResponse = (
  details: PartiallyPlanDetails,
  payment?: RefundablePayment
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
    refund: getRefund(details, payment),
    payments: payments.map(({ id, status, amount, paid_at, inserted_at }) => ({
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
        orderPayments[0] as unknown as RefundablePayment | undefined
      ),
    })
  } catch (error) {
    throw toMedusaError(error, "Couldn't retrieve the Partial.ly plan")
  }
}
