import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { resolvePartially } from "../../../../lib/module"
import { toCheckoutDisplay } from "../../../../lib/settings"

export async function GET(req: MedusaRequest, res: MedusaResponse) {
  const settings = await resolvePartially(req.scope).getSettings()

  res.json({ partially_settings: toCheckoutDisplay(settings) })
}
