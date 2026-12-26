import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { isPartiallyProvider, PARTIALLY_INTEGRATION } from "../../lib/constants"
import { toMedusaError } from "../../lib/errors"
import { resolvePartially } from "../../lib/module"
import { OrderMeta } from "../../lib/order-meta"
import { getCollectedAmount, getPlanState, PlanState } from "../../lib/plan"
import { PartiallyPaymentData } from "../../lib/types"

type Input = {
  session_id: string
  session?: { provider_id: string; data?: unknown }
}

export type PartiallyPlanSummary = {
  id: string
  state: PlanState
  collected: number
  /** What the plan already says about its order. */
  order_meta: Partial<OrderMeta>
}

/** Reads the plan from Partial.ly, so notifications are only ever a hint to look again. */
export const retrievePartiallyPlanStep = createStep(
  "retrieve-partially-plan",
  async ({ session_id, session }: Input, { container }) => {
    const planId = (session?.data as PartiallyPaymentData | undefined)
      ?.partially_payment_plan_id

    // The merchant may use Partial.ly with other stores, whose sessions don't exist here.
    if (!isPartiallyProvider(session?.provider_id) || !planId) {
      return new StepResponse<PartiallyPlanSummary | null>(null)
    }

    try {
      const details = await resolvePartially(container).retrievePlan(planId)
      const { payment_plan: plan } = details

      if (
        plan.integration !== PARTIALLY_INTEGRATION ||
        plan.integration_id !== session_id
      ) {
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .error(
            `Partial.ly plan ${planId} doesn't belong to payment session ${session_id}`
          )
        return new StepResponse<PartiallyPlanSummary | null>(null)
      }

      return new StepResponse<PartiallyPlanSummary | null>({
        id: plan.id,
        state: getPlanState(plan.status),
        collected: getCollectedAmount(details),
        order_meta: {
          medusa_order_id: plan.meta?.medusa_order_id,
          medusa_order_display_id: plan.meta?.medusa_order_display_id,
          medusa_order_url: plan.meta?.medusa_order_url,
        } as Partial<OrderMeta>,
      })
    } catch (error) {
      throw toMedusaError(error, "Couldn't retrieve the Partial.ly plan")
    }
  }
)
