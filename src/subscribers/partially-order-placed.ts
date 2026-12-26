import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { retrieveOrderPlan } from "../lib/order-plan"
import { syncPartiallyPlanWorkflow } from "../workflows/sync-partially-plan"

/** Captures the down payment right away, instead of waiting for Partial.ly's next webhook. */
export default async function partiallyOrderPlacedHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  const plan = await retrieveOrderPlan(container, data.id)

  if (!plan) {
    return
  }

  await syncPartiallyPlanWorkflow(container).run({
    input: { session_id: plan.session_id },
  })
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
