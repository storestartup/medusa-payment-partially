import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { toMedusaError } from "../../../../lib/errors"
import { resolvePartially } from "../../../../lib/module"
import { WebhookStatus } from "../../../../lib/webhooks"
import { setUpPartiallyWebhooksWorkflow } from "../../../../workflows/set-up-partially-webhooks"

type WebhooksResponse = { partially_webhooks: WebhookStatus }

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<WebhooksResponse>
) {
  try {
    res.json({
      partially_webhooks: await resolvePartially(req.scope).getWebhookStatus(),
    })
  } catch (error) {
    throw toMedusaError(error, "Couldn't check the Partial.ly webhooks")
  }
}

export async function POST(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse<WebhooksResponse>
) {
  const { result } = await setUpPartiallyWebhooksWorkflow(req.scope).run()

  res.json({ partially_webhooks: result })
}
