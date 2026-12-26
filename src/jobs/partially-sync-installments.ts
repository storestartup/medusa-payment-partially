import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { PARTIALLY_PROVIDER_PREFIX } from "../lib/constants"
import { syncPartiallyPlanWorkflow } from "../workflows/sync-partially-plan"

const PAGE_SIZE = 100

/** Captures installments whose webhook was missed. Webhooks normally do this right away. */
export default async function partiallySyncInstallmentsJob(
  container: MedusaContainer
) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  let lastId = ""

  while (true) {
    const { data: payments } = await query.graph({
      entity: "payment",
      fields: ["id", "payment_session.id"],
      filters: {
        provider_id: { $like: `${PARTIALLY_PROVIDER_PREFIX}%` },
        captured_at: null,
        canceled_at: null,
        id: { $gt: lastId },
      },
      pagination: { take: PAGE_SIZE, order: { id: "ASC" } },
    })

    for (const { id, payment_session } of payments) {
      if (!payment_session) {
        continue
      }

      try {
        await syncPartiallyPlanWorkflow(container).run({
          input: { session_id: payment_session.id },
        })
      } catch (error) {
        logger.error(`Couldn't sync Partial.ly payment ${id}: ${error}`)
      }
    }

    if (payments.length < PAGE_SIZE) {
      return
    }

    lastId = payments[payments.length - 1].id
  }
}

export const config = {
  name: "partially-sync-installments",
  schedule: "0 */6 * * *",
}
