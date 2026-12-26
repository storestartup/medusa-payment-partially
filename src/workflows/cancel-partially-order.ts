import { BigNumberInput } from "@medusajs/framework/types"
import {
  createWorkflow,
  transform,
  when,
} from "@medusajs/framework/workflows-sdk"
import {
  refundPaymentsWorkflow,
  useQueryGraphStep,
} from "@medusajs/medusa/core-flows"
import { sumAmounts, toAmount } from "../lib/money"
import { getOrderPlan, orderPlanFields } from "../lib/order-plan"
import { cancelPartiallyPlanStep } from "./steps/cancel-partially-plan"
import { syncPartiallyPlanWorkflow } from "./sync-partially-plan"

export type CancelPartiallyOrderInput = { order_id: string }

type CanceledPayment = {
  id: string
  currency_code: string
  captures?: ({ amount: BigNumberInput } | null)[] | null
  refunds?: ({ amount: BigNumberInput } | null)[] | null
}

/**
 * Cancels the plan of a canceled order. Medusa refunds what it has captured, but leaves the plan
 * open, so the customer would keep being charged. An installment collected since the last sync is
 * captured and refunded too.
 */
export const cancelPartiallyOrderWorkflow = createWorkflow(
  "cancel-partially-order",
  function (input: CancelPartiallyOrderInput) {
    const { data: orders } = useQueryGraphStep({
      entity: "order",
      fields: orderPlanFields,
      filters: { id: input.order_id },
    }).config({ name: "get-partially-order" })

    const plan = transform({ orders }, ({ orders }) =>
      orders[0]?.status === "canceled" ? getOrderPlan(orders[0]) : null
    )

    const payments = when(
      "canceled-order-has-partially-plan",
      { plan },
      ({ plan }) => !!plan
    ).then(function () {
      const planInput = transform({ plan }, ({ plan }) => plan!)

      cancelPartiallyPlanStep({ plan_id: planInput.plan_id })

      syncPartiallyPlanWorkflow.runAsStep({
        input: { session_id: planInput.session_id },
      })

      const { data } = useQueryGraphStep({
        entity: "payment",
        fields: ["id", "currency_code", "captures.amount", "refunds.amount"],
        filters: { payment_session_id: planInput.session_id },
      }).config({ name: "get-canceled-partially-payment" })

      return data
    })

    const refunds = transform({ payments }, ({ payments }) =>
      ((payments ?? []) as unknown as CanceledPayment[])
        .map(({ id, currency_code: currency, captures, refunds }) => ({
          payment_id: id,
          amount: sumAmounts(
            [
              ...(captures ?? []).map((capture) =>
                toAmount(capture?.amount ?? 0, currency)
              ),
              ...(refunds ?? []).map(
                (refund) => -toAmount(refund?.amount ?? 0, currency)
              ),
            ],
            currency
          ),
          note: "The order was canceled",
        }))
        .filter(({ amount }) => amount > 0)
    )

    when(
      "canceled-order-has-unrefunded-installment",
      { refunds },
      ({ refunds }) => refunds.length > 0
    ).then(function () {
      refundPaymentsWorkflow.runAsStep({ input: refunds })
    })
  }
)
