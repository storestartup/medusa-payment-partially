import { SubscriberArgs, SubscriberConfig } from "@medusajs/framework"
import { cancelPartiallyOrderWorkflow } from "../workflows/cancel-partially-order"

export default async function partiallyOrderCanceledHandler({
  event: { data },
  container,
}: SubscriberArgs<{ id: string }>) {
  await cancelPartiallyOrderWorkflow(container).run({
    input: { order_id: data.id },
  })
}

export const config: SubscriberConfig = {
  event: "order.canceled",
}
