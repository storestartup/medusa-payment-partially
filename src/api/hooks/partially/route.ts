import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { MedusaError } from "@medusajs/framework/utils"
import {
  PARTIALLY_INTEGRATION,
  PARTIALLY_SIGNATURE_HEADER,
} from "../../../lib/constants"
import { cancelOrderFromPartially } from "../../../lib/cancel-order"
import { resolvePartially } from "../../../lib/module"
import { PartiallyPlan, PartiallyWebhookEvent } from "../../../lib/types"
import { WEBHOOK_EVENTS } from "../../../lib/webhooks"
import { syncPartiallyPlanWorkflow } from "../../../workflows/sync-partially-plan"

type PartiallyWebhook = {
  event?: PartiallyWebhookEvent
  /** Set with `plan_canceled`, when the merchant chose to cancel the order too. */
  medusa_cancel_order?: boolean
  data?: {
    payment_plan?: Partial<PartiallyPlan>
    payment?: { payment_plan?: Partial<PartiallyPlan> }
  }
}

/**
 * Receives the merchant's Partial.ly webhooks. A failure is answered with an error on purpose,
 * because Partial.ly then sends the webhook again.
 */
export async function POST(
  req: MedusaRequest<PartiallyWebhook>,
  res: MedusaResponse
) {
  const isValid = await resolvePartially(req.scope).isValidSignature(
    req.rawBody,
    req.headers[PARTIALLY_SIGNATURE_HEADER]
  )

  if (!isValid) {
    throw new MedusaError(MedusaError.Types.UNAUTHORIZED, "Invalid signature")
  }

  const { event, data, medusa_cancel_order: cancelOrder } = req.body
  const plan = data?.payment_plan ?? data?.payment?.payment_plan

  if (
    event &&
    WEBHOOK_EVENTS.includes(event) &&
    plan?.integration === PARTIALLY_INTEGRATION &&
    plan.integration_id
  ) {
    await syncPartiallyPlanWorkflow(req.scope).run({
      input: { session_id: plan.integration_id },
    })

    if (event === "plan_canceled" && cancelOrder === true) {
      await cancelOrderFromPartially(req.scope, plan.integration_id)
    }
  }

  res.json({ received: true })
}
