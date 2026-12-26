import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { acquireLockStep, releaseLockStep } from "@medusajs/medusa/core-flows"
import { randomUUID } from "node:crypto"
import { setUpPartiallyWebhooksStep } from "./steps/set-up-partially-webhooks"

/** Makes sure Partial.ly tells this server about payments. Running it again changes nothing. */
export const setUpPartiallyWebhooksWorkflow = createWorkflow(
  "set-up-partially-webhooks",
  function () {
    const ownerId = transform(
      {},
      () => `set-up-partially-webhooks:${randomUUID()}`
    )

    // Two runs at once would both find the webhooks missing, and add them twice.
    acquireLockStep({
      key: "partially:webhooks",
      ownerId,
      timeout: 30,
      ttl: 120,
    })

    const status = setUpPartiallyWebhooksStep()

    releaseLockStep({ key: "partially:webhooks", ownerId })

    return new WorkflowResponse(status)
  }
)
