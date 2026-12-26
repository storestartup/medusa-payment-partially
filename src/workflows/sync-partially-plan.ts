import { BigNumberInput } from "@medusajs/framework/types"
import {
  createWorkflow,
  transform,
  when,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import {
  acquireLockStep,
  capturePaymentWorkflow,
  releaseLockStep,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import { randomUUID } from "node:crypto"
import { sumAmounts, toAmount } from "../lib/money"
import { getCaptureDelta } from "../lib/plan"
import { PartiallyPaymentData } from "../lib/types"
import { placePartiallyOrderStep } from "./steps/place-partially-order"
import { preparePartiallyCaptureStep } from "./steps/prepare-partially-capture"
import { retrievePartiallyPlanStep } from "./steps/retrieve-partially-plan"
import { savePartiallyOrderMetaStep } from "./steps/save-partially-order-meta"

export type SyncPartiallyPlanInput = { session_id: string }

type SyncedPayment = {
  id: string
  amount: BigNumberInput
  currency_code: string
  data?: PartiallyPaymentData | null
  canceled_at?: string | Date | null
  captures?: ({ amount: BigNumberInput } | null)[] | null
}

/**
 * Brings Medusa in line with a plan: places the order if the plan opened without one, and captures
 * what the customer has paid since the last sync. It also shows the order on the plan's page. Running it again changes nothing, so repeated or
 * out-of-order notifications are safe.
 */
export const syncPartiallyPlanWorkflow = createWorkflow(
  "sync-partially-plan",
  function (input: SyncPartiallyPlanInput) {
    const lock = transform({ input }, ({ input }) => ({
      key: `partially:${input.session_id}`,
      ownerId: `sync-partially-plan:${randomUUID()}`,
    }))

    acquireLockStep({
      key: lock.key,
      ownerId: lock.ownerId,
      timeout: 10,
      ttl: 120,
      executeOnSubWorkflow: true,
    })

    const { data: sessions } = useQueryGraphStep({
      entity: "payment_session",
      fields: ["id", "provider_id", "data", "payment.id"],
      filters: { id: input.session_id },
    }).config({ name: "get-partially-session" })

    const session = transform({ sessions }, ({ sessions }) => sessions[0])

    const plan = retrievePartiallyPlanStep({
      session_id: input.session_id,
      session,
    })

    when(
      "partially-plan-opened-without-order",
      { plan, session },
      ({ plan, session }) =>
        plan?.state === "authorized" && !session?.payment?.id
    ).then(function () {
      placePartiallyOrderStep({ session_id: input.session_id })
    })

    // Read after placing the order, which creates the payment.
    const { data: payments } = useQueryGraphStep({
      entity: "payment",
      fields: [
        "id",
        "amount",
        "currency_code",
        "data",
        "canceled_at",
        "captures.amount",
      ],
      filters: { payment_session_id: input.session_id },
    }).config({ name: "get-partially-payment" })

    const capture = transform({ plan, payments }, ({ plan, payments }) => {
      const payment = payments[0] as unknown as SyncedPayment | undefined

      if (!plan || !payment || payment.canceled_at) {
        return null
      }

      const { currency_code: currency } = payment
      const captured = sumAmounts(
        (payment.captures ?? []).map((capture) =>
          toAmount(capture?.amount ?? 0, currency)
        ),
        currency
      )

      return {
        payment_id: payment.id,
        data: payment.data ?? {},
        captured,
        amount: getCaptureDelta({
          collected: plan.collected,
          captured,
          paymentAmount: toAmount(payment.amount, currency),
          currency,
        }),
      }
    })

    when(
      "partially-installment-collected",
      { capture },
      ({ capture }) => !!capture && capture.amount > 0
    ).then(function () {
      const captureInput = transform({ capture }, ({ capture }) => capture!)

      preparePartiallyCaptureStep(captureInput)

      const paymentInput = transform({ captureInput }, ({ captureInput }) => ({
        payment_id: captureInput.payment_id,
        amount: captureInput.amount,
      }))

      capturePaymentWorkflow.runAsStep({ input: paymentInput })
    })

    savePartiallyOrderMetaStep({ session_id: input.session_id, plan })

    releaseLockStep({
      key: lock.key,
      ownerId: lock.ownerId,
      executeOnSubWorkflow: true,
    })

    const captured = transform(
      { capture },
      ({ capture }) => capture?.amount ?? 0
    )

    return new WorkflowResponse({ captured })
  }
)
