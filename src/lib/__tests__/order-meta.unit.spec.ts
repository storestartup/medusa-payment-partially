import { getAdminUrl, getOrderMeta, isOrderMetaSaved } from "../order-meta"

const backendUrl = "https://api.example.com/"

describe("getAdminUrl", () => {
  it("uses the admin's path", () => {
    expect(getAdminUrl(backendUrl, {})).toBe("https://api.example.com/app")
    expect(getAdminUrl(backendUrl, { admin: { path: "/dashboard" } })).toBe(
      "https://api.example.com/dashboard"
    )
    expect(getAdminUrl(backendUrl, { admin: { path: "/" } })).toBe(
      "https://api.example.com"
    )
  })

  it("has no address for a disabled admin, except on a worker", () => {
    const admin = { disable: true }
    expect(getAdminUrl(backendUrl, { admin })).toBeNull()
    expect(
      getAdminUrl(backendUrl, { admin, projectConfig: { workerMode: "worker" } })
    ).toBe("https://api.example.com/app")
  })
})

describe("order meta", () => {
  const meta = getOrderMeta(
    { id: "order_1", display_id: 12 },
    "https://api.example.com/app"
  )

  it("describes the order", () => {
    expect(meta).toEqual({
      medusa_order_id: "order_1",
      medusa_order_display_id: 12,
      medusa_order_url: "https://api.example.com/app/orders/order_1",
    })
    expect(getOrderMeta({ id: "order_1" }, null)).toEqual({
      medusa_order_id: "order_1",
    })
  })

  it("is only sent again when something is missing or different", () => {
    expect(isOrderMetaSaved({ ...meta }, meta)).toBe(true)
    expect(isOrderMetaSaved({}, meta)).toBe(false)
    expect(
      isOrderMetaSaved({ ...meta, medusa_order_url: "https://evil.test" }, meta)
    ).toBe(false)
  })
})
