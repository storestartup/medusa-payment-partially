import { getVisiblePayments } from "../plan"
import { PartiallyPayment, PartiallyPaymentStatus } from "../types"

const payment = (
  id: string,
  status: PartiallyPaymentStatus,
  time: string
): PartiallyPayment => ({
  id,
  status,
  amount: 150,
  customer_fee_amount: null,
  paid_at: status === "paid" ? `2027-01-10T${time}:00Z` : null,
  inserted_at: `2027-01-10T${time}:00Z`,
})

const visible = (...payments: PartiallyPayment[]) =>
  getVisiblePayments(payments).map(({ id }) => id)

describe("getVisiblePayments", () => {
  it("hides attempts that were never finished", () => {
    expect(visible(payment("a", "requires_payment_method", "12:00"))).toEqual([])
  })

  it("hides failed attempts once a later payment succeeds", () => {
    expect(
      visible(
        payment("a", "failed", "12:00"),
        payment("b", "requires_action", "12:01"),
        payment("c", "paid", "12:02")
      )
    ).toEqual(["c"])
  })

  it("keeps a failure that no later payment resolved", () => {
    expect(visible(payment("a", "failed", "12:00"))).toEqual(["a"])
    expect(
      visible(payment("a", "paid", "12:00"), payment("b", "failed", "12:01"))
    ).toEqual(["a", "b"])
  })

  it("keeps payments that are still clearing", () => {
    expect(
      visible(payment("a", "pending", "12:00"), payment("b", "paid", "12:01"))
    ).toEqual(["a", "b"])
  })
})
