import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { toMedusaError } from "../../../../../lib/errors"
import { resolvePartially } from "../../../../../lib/module"
import { retrieveOrderPlan } from "../../../../../lib/order-plan"
import { getCollectedAmount, getRemainingInstallments } from "../../../../../lib/plan"
import { PartiallyPlanDetails } from "../../../../../lib/types"

const toPlanResponse = (details: PartiallyPlanDetails) => {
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
    res.json({ partially_plan: toPlanResponse(details) })
  } catch (error) {
    throw toMedusaError(error, "Couldn't retrieve the Partial.ly plan")
  }
}
