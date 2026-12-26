import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { toMedusaError } from "../../lib/errors"
import { resolvePartially } from "../../lib/module"
import { canStillCharge } from "../../lib/plan"

type Input = { plan_id: string }

/** Stops future installments. It can't be undone, since a canceled plan can't be reopened as is. */
export const cancelPartiallyPlanStep = createStep(
  "cancel-partially-plan",
  async ({ plan_id }: Input, { container }) => {
    const partially = resolvePartially(container)

    try {
      const { payment_plan: plan } = await partially.retrievePlan(plan_id)

      if (canStillCharge(plan.status)) {
        await partially.cancelPlan(plan_id)
      }
    } catch (error) {
      throw toMedusaError(error, `Couldn't cancel Partial.ly plan ${plan_id}`)
    }

    return new StepResponse(void 0)
  }
)
