import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { getOrderPlan, orderPlanFields } from "../lib/order-plan"
import { cancelPartiallyOrderWorkflow } from "../workflows/cancel-partially-order"

const PAGE_SIZE = 100
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

/**
 * Retries canceling the plans of recently canceled orders, since a plan that stays open keeps
 * charging the customer. Orders that were already handled aren't changed.
 */
export default async function partiallyCancelPlansJob(
  container: MedusaContainer
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const since = new Date(Date.now() - MAX_AGE_MS)
  let lastId = ""

  while (true) {
    const { data: orders } = await query.graph({
      entity: "order",
      fields: orderPlanFields,
      filters: {
        status: "canceled",
        canceled_at: { $gte: since },
        id: { $gt: lastId },
      },
      pagination: { take: PAGE_SIZE, order: { id: "ASC" } },
    })

    for (const order of orders) {
      if (!getOrderPlan(order)) {
        continue
      }

      try {
        await cancelPartiallyOrderWorkflow(container).run({
          input: { order_id: order.id },
        })
      } catch (error) {
        logger.error(
          `Couldn't cancel the Partial.ly plan of order ${order.id}: ${error}`
        )
      }
    }

    if (orders.length < PAGE_SIZE) {
      return
    }

    lastId = orders[orders.length - 1].id
  }
}

export const config = {
  name: "partially-cancel-plans",
  schedule: "30 * * * *",
}
