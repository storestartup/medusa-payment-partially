import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { resolvePartially } from "../../lib/module"
import { getOrderMeta, isOrderMetaSaved } from "../../lib/order-meta"
import { retrieveSessionOrder } from "../../lib/order-plan"
import { PartiallyPlanSummary } from "./retrieve-partially-plan"

type Input = { session_id: string; plan: PartiallyPlanSummary | null }

/**
 * Shows the order on the plan's page in Partial.ly. The order doesn't exist yet when the plan is
 * created, so this happens on the first sync after it's placed. It's only informative, so a failure
 * is left to the next sync instead of holding up a capture.
 */
export const savePartiallyOrderMetaStep = createStep(
  "save-partially-order-meta",
  async ({ session_id, plan }: Input, { container }) => {
    if (!plan) {
      return new StepResponse(void 0)
    }

    try {
      const order = await retrieveSessionOrder(container, session_id)

      if (order) {
        const partially = resolvePartially(container)
        const meta = getOrderMeta(
          order,
          await partially.getAdminUrl(
            container.resolve(ContainerRegistrationKeys.CONFIG_MODULE)
          )
        )

        if (!isOrderMetaSaved(plan.order_meta, meta)) {
          await partially.savePlanMeta(plan.id, meta)
        }
      }
    } catch (error) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`Couldn't add the order to Partial.ly plan ${plan.id}: ${error}`)
    }

    return new StepResponse(void 0)
  }
)
