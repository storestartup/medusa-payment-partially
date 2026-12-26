import { MedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { DEFAULT_PARTIALLY_PROVIDER_ID } from "../../../../../../lib/constants"
import { createPartiallyCheckoutWorkflow } from "../../../../../../workflows/create-partially-checkout"
import { CreatePartiallyCheckoutSchema } from "../../middlewares"

export async function POST(
  req: MedusaRequest<CreatePartiallyCheckoutSchema>,
  res: MedusaResponse
) {
  const { result } = await createPartiallyCheckoutWorkflow(req.scope).run({
    input: {
      cart_id: req.params.id,
      provider_id: DEFAULT_PARTIALLY_PROVIDER_ID,
      ...req.validatedBody,
    },
  })

  res.json({ purchase_url: result.purchase_url })
}
