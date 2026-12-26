import { getRemainingInstallments } from "../plan"
import { PartiallyPlan } from "../types"

const installments = ["2027-01-10", "2027-02-10", "2027-02-13", "2027-03-10"].map(
  (date, index) => ({ id: `i${index}`, amount: 25, scheduled: `${date}T12:00:00Z` })
)

const remaining = (
  next_installment_id: string | null,
  plan: Partial<PartiallyPlan> = {}
) =>
  getRemainingInstallments({
    payment_plan: { status: "open", balance: 50, ...plan } as PartiallyPlan,
    payment_schedule: { next_installment_id },
    installments,
  }).map(({ id }) => id)

describe("getRemainingInstallments", () => {
  it("leaves out installments that were already paid or attempted", () => {
    expect(remaining("i0")).toEqual(["i0", "i1", "i2", "i3"])
    // The February installment failed, so the retry three days later is next.
    expect(remaining("i2")).toEqual(["i2", "i3"])
  })

  it("keeps what a defaulted plan still owes", () => {
    expect(remaining("i3", { status: "defaulted" })).toEqual(["i3"])
  })

  it("is empty when nothing is left to collect", () => {
    expect(remaining("i3", { balance: 0 })).toEqual([])
    expect(remaining("i3", { status: "paid" })).toEqual([])
    expect(remaining("i3", { status: "canceled" })).toEqual([])
    expect(remaining(null)).toEqual([])
  })
})
