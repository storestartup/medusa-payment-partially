import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { toMedusaError } from "../../lib/errors"
import { resolvePartially } from "../../lib/module"
import { canCancelPlan, mustSettleInPartially } from "../../lib/plan"

type Input = { plan_id: string }

/** Stops future installments. It can't be undone, since a canceled plan can't be reopened as is. */
export const cancelPartiallyPlanStep = createStep(
  "cancel-partially-plan",
  async ({ plan_id }: Input, { container }) => {
    const partially = resolvePartially(container)

    try {
      const { payment_plan: plan } = await partially.retrievePlan(plan_id)

      if (canCancelPlan(plan.status)) {
        await partially.cancelPlan(plan_id)
      } else if (mustSettleInPartially(plan.status)) {
        // Failing here would keep the order's captured payments from being refunded.
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .warn(
            `Partial.ly plan ${plan_id} is ${plan.status}, so it can't be canceled from Medusa. Settle it in Partial.ly.`
          )
      }
    } catch (error) {
      throw toMedusaError(error, `Couldn't cancel Partial.ly plan ${plan_id}`)
    }

    return new StepResponse(void 0)
  }
)
