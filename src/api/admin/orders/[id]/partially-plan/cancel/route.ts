import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { retrieveOrderPlan } from "../../../../../../lib/order-plan"
import { cancelPartiallyOrderPlanWorkflow } from "../../../../../../workflows/cancel-partially-order-plan"

/** Cancels only the plan. Medusa's own cancel action cancels the order, and refunds it. */
export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<{ canceled: true }>
) {
  const plan = await retrieveOrderPlan(req.scope, req.params.id)

  if (!plan) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The order has no Partial.ly plan"
    )
  }

  await cancelPartiallyOrderPlanWorkflow(req.scope).run({
    input: { plan_id: plan.plan_id },
  })

  res.json({ canceled: true })
}
