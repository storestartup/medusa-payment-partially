import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import { retrieveOrderPlan } from "../../../../../../lib/order-plan"
import { syncPartiallyPlanWorkflow } from "../../../../../../workflows/sync-partially-plan"

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<{ captured: number }>
) {
  const plan = await retrieveOrderPlan(req.scope, req.params.id)

  if (!plan) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      "The order has no Partial.ly plan"
    )
  }

  const { result } = await syncPartiallyPlanWorkflow(req.scope).run({
    input: { session_id: plan.session_id },
  })

  res.json(result)
}
