import { MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { PartiallyCart } from "../../lib/cart"
import { resolvePartially } from "../../lib/module"

type Input = {
  cart?: PartiallyCart
  success_url: string
  cancel_url: string
}

/** Checks what Partial.ly needs before anything is created. */
export const validatePartiallyCheckoutStep = createStep(
  "validate-partially-checkout",
  async ({ cart, success_url, cancel_url }: Input, { container }) => {
    const partially = resolvePartially(container)

    if (!cart) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart not found")
    }

    if (cart.completed_at) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "This cart was already completed"
      )
    }

    const areReturnUrlsAllowed = await Promise.all(
      [success_url, cancel_url].map((url) => partially.isAllowedReturnUrl(url))
    )

    if (areReturnUrlsAllowed.includes(false)) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The return URLs must be on one of the plugin's allowed origins"
      )
    }

    if (!cart.email || !cart.shipping_address || !cart.payment_collection) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "The cart needs an email, a shipping address, and a payment collection to check out with Partial.ly"
      )
    }

    return new StepResponse(void 0)
  }
)
