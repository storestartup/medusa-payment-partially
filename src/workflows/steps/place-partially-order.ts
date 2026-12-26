import { ContainerRegistrationKeys, PaymentActions } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { processPaymentWorkflow } from "@medusajs/medusa/core-flows"

type Input = { session_id: string }

/**
 * Places the order for an opened plan, the same way Medusa handles payment webhooks. It runs on its
 * own rather than as a nested workflow, because Medusa skips the cart's lock when nested, and the
 * customer's browser may be placing the same order.
 */
export const placePartiallyOrderStep = createStep(
  "place-partially-order",
  async ({ session_id }: Input, { container }) => {
    await processPaymentWorkflow(container).run({
      input: {
        action: PaymentActions.AUTHORIZED,
        data: { session_id, amount: 0 },
      },
    })

    const { data: payments } = await container
      .resolve(ContainerRegistrationKeys.QUERY)
      .graph({
        entity: "payment",
        fields: ["id"],
        filters: { payment_session_id: session_id },
      })

    if (!payments.length) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .error(
          `The Partial.ly plan for payment session ${session_id} is open, but its order couldn't be placed. It will be retried.`
        )
    }

    return new StepResponse(void 0)
  }
)
