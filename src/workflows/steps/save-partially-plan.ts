import { BigNumberInput } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { GatewayPurchase, PartiallyPaymentData } from "../../lib/types"

type Input = {
  session: { id: string; amount: BigNumberInput; currency_code: string }
  purchase: GatewayPurchase
}

/** Links the plan to the payment session, so it can be verified when the customer returns. */
export const savePartiallyPlanStep = createStep(
  "save-partially-plan",
  async ({ session, purchase }: Input, { container }) => {
    const data: PartiallyPaymentData = {
      session_id: session.id,
      partially_payment_plan_id: purchase.plan_id,
      partially_purchase_url: purchase.purchase_url,
    }

    await container.resolve(Modules.PAYMENT).updatePaymentSession({
      id: session.id,
      amount: session.amount,
      currency_code: session.currency_code,
      data,
    })

    return new StepResponse(void 0, session)
  },
  async (session, { container }) => {
    if (!session) {
      return
    }

    await container.resolve(Modules.PAYMENT).updatePaymentSession({
      id: session.id,
      amount: session.amount,
      currency_code: session.currency_code,
      data: {
        session_id: session.id,
        partially_payment_plan_id: null,
        partially_purchase_url: null,
      },
    })
  }
)
