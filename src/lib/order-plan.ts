import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { isPartiallyProvider } from "./constants"
import { PartiallyPaymentData } from "./types"

type PaidOrder = {
  payment_collections?:
    | ({
        payment_sessions?:
          | ({
              id: string
              provider_id: string
              data?: unknown
              payment?: { id: string } | null
            } | null)[]
          | null
      } | null)[]
    | null
}

export const orderPlanFields = [
  "id",
  "status",
  "payment_collections.payment_sessions.id",
  "payment_collections.payment_sessions.provider_id",
  "payment_collections.payment_sessions.data",
  "payment_collections.payment_sessions.payment.id",
]

/** Finds the plan that pays for an order, or `null` if the order was paid another way. */
export const getOrderPlan = (order?: PaidOrder) => {
  for (const collection of order?.payment_collections ?? []) {
    for (const session of collection?.payment_sessions ?? []) {
      const planId = (session?.data as PartiallyPaymentData | undefined)
        ?.partially_payment_plan_id

      if (session?.payment && planId && isPartiallyProvider(session.provider_id)) {
        return { plan_id: planId, session_id: session.id }
      }
    }
  }

  return null
}

export const retrieveOrderPlan = async (
  container: MedusaContainer,
  orderId: string
) => {
  const { data: orders } = await container
    .resolve(ContainerRegistrationKeys.QUERY)
    .graph({
      entity: "order",
      fields: orderPlanFields,
      filters: { id: orderId },
    })

  return getOrderPlan(orders[0] as PaidOrder | undefined)
}
