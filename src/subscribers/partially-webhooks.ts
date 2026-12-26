import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { retrieveOrderPlan } from "../lib/order-plan"
import { setUpPartiallyWebhooksWorkflow } from "../workflows/set-up-partially-webhooks"

/** Sets up the webhooks with a store's first plan, so its next payment is captured right away. */
export default async function partiallyWebhooksHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  if (await retrieveOrderPlan(container, data.id)) {
    await setUpPartiallyWebhooksWorkflow(container).run()
  }
}

export const config: SubscriberConfig = {
  event: "order.placed",
}
