import {
  createWorkflow,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  createPaymentSessionsWorkflow,
  releaseLockStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import { randomUUID } from "node:crypto"
import { PartiallyCart, partiallyCartFields } from "../lib/cart"
import { createPartiallyPlanStep } from "./steps/create-partially-plan"
import { savePartiallyPlanStep } from "./steps/save-partially-plan"
import { validatePartiallyCheckoutStep } from "./steps/validate-partially-checkout"

export type CreatePartiallyCheckoutInput = {
  cart_id: string
  provider_id: string
  /** Where Partial.ly sends the customer after they accept the plan. */
  success_url: string
  /** Where Partial.ly sends the customer if they back out. */
  cancel_url: string
}

/**
 * Creates a payment plan from the cart and returns the Partial.ly checkout URL to redirect to.
 * Creating the payment session deletes the previous one, along with its unpaid plan.
 */
export const createPartiallyCheckoutWorkflow = createWorkflow(
  "create-partially-checkout",
  function (input: CreatePartiallyCheckoutInput) {
    const lock = transform({ input }, ({ input }) => ({
      key: input.cart_id,
      ownerId: `create-partially-checkout:${randomUUID()}`,
    }))

    // Keeps the cart from changing between reading its total and creating the plan.
    acquireLockStep({
      key: lock.key,
      ownerId: lock.ownerId,
      timeout: 5,
      ttl: 60,
    })

    const { data: carts } = useQueryGraphStep({
      entity: "cart",
      fields: partiallyCartFields,
      filters: { id: input.cart_id },
    }).config({ name: "get-partially-cart" })

    const cart = transform(
      { carts },
      ({ carts }) => carts[0] as unknown as PartiallyCart
    )

    validatePartiallyCheckoutStep({
      cart,
      success_url: input.success_url,
      cancel_url: input.cancel_url,
    })

    const sessionInput = transform({ cart, input }, ({ cart, input }) => ({
      payment_collection_id: cart.payment_collection!.id,
      provider_id: input.provider_id,
    }))

    const session = createPaymentSessionsWorkflow.runAsStep({
      input: sessionInput,
    })

    const purchase = createPartiallyPlanStep({
      cart,
      session,
      success_url: input.success_url,
      cancel_url: input.cancel_url,
    })

    savePartiallyPlanStep({ session, purchase })

    releaseLockStep({ key: lock.key, ownerId: lock.ownerId })

    return new WorkflowResponse(purchase)
  }
)
