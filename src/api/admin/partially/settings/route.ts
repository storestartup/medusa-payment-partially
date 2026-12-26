import {
  AuthenticatedMedusaRequest,
  MedusaResponse,
} from "@medusajs/framework/http"
import { resolvePartially } from "../../../../lib/module"
import { DEFAULT_CHECKOUT_LABEL } from "../../../../lib/settings"
import { updatePartiallySettingsWorkflow } from "../../../../workflows/update-partially-settings"
import { UpdatePartiallySettingsSchema } from "./middlewares"

export async function GET(
  req: AuthenticatedMedusaRequest,
  res: MedusaResponse
) {
  const settings = await resolvePartially(req.scope).getSettings()

  res.json({
    partially_settings: settings,
    default_checkout_label: DEFAULT_CHECKOUT_LABEL,
  })
}

export async function POST(
  req: AuthenticatedMedusaRequest<UpdatePartiallySettingsSchema>,
  res: MedusaResponse
) {
  const { result } = await updatePartiallySettingsWorkflow(req.scope).run({
    input: req.validatedBody,
  })

  res.json({
    partially_settings: result,
    default_checkout_label: DEFAULT_CHECKOUT_LABEL,
  })
}
