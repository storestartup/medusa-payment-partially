import { UpdatePartiallySettingsSchema } from "../../api/admin/partially/settings/middlewares"
import { DEFAULT_CHECKOUT_LABEL, toCheckoutDisplay } from "../settings"

describe("checkout settings", () => {
  it.each([null, ""])("shows the default label for %p", (checkout_label) => {
    expect(
      toCheckoutDisplay({ checkout_label, show_partially_icon: false })
    ).toEqual({
      checkout_label: DEFAULT_CHECKOUT_LABEL,
      show_partially_icon: false,
    })
  })

  it("trims labels and clears blank ones", () => {
    const parse = (checkout_label: unknown) =>
      UpdatePartiallySettingsSchema.parse({ checkout_label }).checkout_label

    expect(parse("  Pay monthly ")).toBe("Pay monthly")
    expect(parse("   ")).toBeNull()
    expect(parse(null)).toBeNull()
  })

  it("leaves out settings that weren't sent", () => {
    expect(
      UpdatePartiallySettingsSchema.parse({ show_partially_icon: false })
    ).toEqual({ show_partially_icon: false })
  })

  it("rejects long labels and unknown settings", () => {
    expect(
      UpdatePartiallySettingsSchema.safeParse({
        checkout_label: "a".repeat(81),
      }).success
    ).toBe(false)
    expect(
      UpdatePartiallySettingsSchema.safeParse({ api_key: "x" }).success
    ).toBe(false)
  })
})
