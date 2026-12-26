import { UpdatePaymentDTO } from "@medusajs/framework/types"
import { Modules } from "@medusajs/framework/utils"
import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { PartiallyPaymentData } from "../../lib/types"

type Input = {
  payment_id: string
  data: PartiallyPaymentData
  captured: number
  amount: number
}

/** Tells the payment provider which amount is about to be captured. See its `capturePayment`. */
export const preparePartiallyCaptureStep = createStep(
  "prepare-partially-capture",
  async ({ payment_id, data, captured, amount }: Input, { container }) => {
    // The payment service stores `data`, but its type only declares the ID.
    const update: UpdatePaymentDTO & { data: PartiallyPaymentData } = {
      id: payment_id,
      data: {
        ...data,
        captured_amount: captured,
        pending_capture_amount: amount,
      },
    }

    await container.resolve(Modules.PAYMENT).updatePayment(update)

    return new StepResponse(void 0, { payment_id, data })
  },
  async (previous, { container }) => {
    if (!previous) {
      return
    }

    const update: UpdatePaymentDTO & { data: PartiallyPaymentData } = {
      id: previous.payment_id,
      data: { ...previous.data, pending_capture_amount: null },
    }

    await container.resolve(Modules.PAYMENT).updatePayment(update)
  }
)
