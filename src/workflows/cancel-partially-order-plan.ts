import {
  createWorkflow,
  transform,
} from "@medusajs/framework/workflows-sdk"
import { cancelPartiallyPlanStep } from "./steps/cancel-partially-plan"

export type CancelPartiallyOrderPlanInput = { plan_id: string }

/**
 * Stops a plan's future payments at the merchant's request. Nothing is refunded and the order stays
 * open, the same as when a plan is canceled in Partial.ly.
 */
export const cancelPartiallyOrderPlanWorkflow = createWorkflow(
  "cancel-partially-order-plan",
  function (input: CancelPartiallyOrderPlanInput) {
    const planInput = transform({ input }, ({ input }) => ({
      plan_id: input.plan_id,
      is_required: true,
    }))

    cancelPartiallyPlanStep(planInput)
  }
)
