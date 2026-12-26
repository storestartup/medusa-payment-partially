import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { PARTIALLY_PROVIDER_PREFIX } from "../lib/constants"
import { PartiallyPaymentData } from "../lib/types"
import { syncPartiallyPlanWorkflow } from "../workflows/sync-partially-plan"

const PAGE_SIZE = 100
/** Long enough for a bank debit down payment to clear. */
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000

/**
 * Places orders for plans that opened without Medusa hearing about it. Partial.ly sends the checkout
 * notification only once, so it's lost if the server is down at that moment.
 */
export default async function partiallyPlaceOrdersJob(
  container: MedusaContainer
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const since = new Date(Date.now() - MAX_AGE_MS)
  let lastId = ""

  while (true) {
    const { data: sessions } = await query.graph({
      entity: "payment_session",
      fields: ["id", "data"],
      filters: {
        provider_id: { $like: `${PARTIALLY_PROVIDER_PREFIX}%` },
        status: "pending",
        created_at: { $gte: since },
        id: { $gt: lastId },
      },
      pagination: { take: PAGE_SIZE, order: { id: "ASC" } },
    })

    for (const { id, data } of sessions) {
      if (!(data as PartiallyPaymentData | null)?.partially_payment_plan_id) {
        continue
      }

      try {
        await syncPartiallyPlanWorkflow(container).run({
          input: { session_id: id },
        })
      } catch (error) {
        logger.error(`Couldn't sync Partial.ly payment session ${id}: ${error}`)
      }
    }

    if (sessions.length < PAGE_SIZE) {
      return
    }

    lastId = sessions[sessions.length - 1].id
  }
}

export const config = {
  name: "partially-place-orders",
  schedule: "*/10 * * * *",
}
