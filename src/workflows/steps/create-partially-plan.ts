import { BigNumberInput } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { buildGatewayPurchase, PartiallyCart } from "../../lib/cart"
import { PartiallyApiError } from "../../lib/client"
import { toMedusaError } from "../../lib/errors"
import { resolvePartially } from "../../lib/module"
import { toAmount } from "../../lib/money"

type Input = {
  cart: PartiallyCart
  session: { id: string; amount: BigNumberInput; provider_id: string }
  success_url: string
  cancel_url: string
}

/** Creates the plan in Partial.ly and returns the hosted checkout's URL. */
export const createPartiallyPlanStep = createStep(
  "create-partially-plan",
  async ({ cart, session, success_url, cancel_url }: Input, { container }) => {
    const partially = resolvePartially(container)
    const { currency_code: currency } = cart

    if (toAmount(session.amount, currency) !== toAmount(cart.total, currency)) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The cart changed during checkout. Please try again."
      )
    }

    try {
      const purchase = await partially.createGatewayPurchase(
        buildGatewayPurchase(cart, {
          session_id: session.id,
          success_url,
          cancel_url,
          notify_url: await partially.getNotifyUrl(session.provider_id),
        })
      )

      return new StepResponse(purchase, purchase.plan_id)
    } catch (error) {
      if (error instanceof PartiallyApiError && error.isUnavailable) {
        throw new MedusaError(
          MedusaError.Types.NOT_ALLOWED,
          error.message,
          "partially_unavailable"
        )
      }

      throw toMedusaError(error, "Couldn't start the Partial.ly checkout")
    }
  },
  async (planId, { container }) => {
    if (!planId) {
      return
    }

    try {
      await resolvePartially(container).deletePlan(planId)
    } catch (error) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(`Couldn't delete the unused Partial.ly plan ${planId}: ${error}`)
    }
  }
)
