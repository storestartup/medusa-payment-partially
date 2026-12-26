import { MedusaContainer } from "@medusajs/framework/types"
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
} from "@medusajs/framework/utils"
import { cancelOrderWorkflow } from "@medusajs/medusa/core-flows"
import { resolvePartially } from "./module"
import { retrieveOrderPlan, retrieveSessionOrder } from "./order-plan"

/**
 * Cancels the order of a plan that the merchant canceled in Partial.ly, when they chose to cancel
 * both. As always in Medusa, this refunds what was captured. Webhooks can arrive more than once, so
 * an order that's already canceled is left alone.
 */
export const cancelOrderFromPartially = async (
  container: MedusaContainer,
  sessionId: string
) => {
  await container.resolve(Modules.LOCKING).execute(
    `partially-cancel-order:${sessionId}`,
    async () => {
      const order = await retrieveSessionOrder(container, sessionId)

      if (!order || order.status === "canceled") {
        return
      }

      const plan = await retrieveOrderPlan(container, order.id)

      if (plan?.session_id !== sessionId) {
        return
      }

      // An old webhook must not cancel the order of a plan that was reopened since.
      if (!(await resolvePartially(container).waitUntilCanceled(plan.plan_id))) {
        throw new MedusaError(
          MedusaError.Types.CONFLICT,
          `Partial.ly plan ${plan.plan_id} isn't canceled`
        )
      }

      try {
        await cancelOrderWorkflow(container).run({
          input: { order_id: order.id },
        })
      } catch (error) {
        if ((error as MedusaError)?.type !== MedusaError.Types.NOT_ALLOWED) {
          throw error
        }

        // Such as an order that was fulfilled. Sending the webhook again wouldn't help, and
        // Partial.ly turns off webhooks that keep failing.
        container
          .resolve(ContainerRegistrationKeys.LOGGER)
          .error(
            `Partial.ly asked to cancel order ${order.id}, but Medusa can't cancel it: ${(error as MedusaError).message}`
          )
      }
    },
    { timeout: 30 }
  )
}
