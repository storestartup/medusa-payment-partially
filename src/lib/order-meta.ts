/** What Partial.ly needs to show the Medusa order on its plan's page. */
export type OrderMeta = {
  medusa_order_id: string
  medusa_order_display_id?: number
  medusa_order_url?: string
}

type AdminConfig = {
  projectConfig?: { workerMode?: string }
  admin?: { path?: string; disable?: boolean }
}

const trimSlashes = (value: string) => value.replace(/^\/+|\/+$/g, "")

/** The Medusa Admin's address, or `null` if this backend doesn't serve it. */
export const getAdminUrl = (
  backendUrl: string,
  { projectConfig, admin }: AdminConfig
) => {
  // Workers don't serve the admin themselves, but the server next to them does.
  if (admin?.disable && projectConfig?.workerMode !== "worker") {
    return null
  }

  const path = trimSlashes(admin?.path ?? "/app")

  return [backendUrl.replace(/\/+$/, ""), path].filter(Boolean).join("/")
}

export const getOrderMeta = (
  order: { id: string; display_id?: number | null },
  adminUrl: string | null
): OrderMeta => ({
  medusa_order_id: order.id,
  ...(order.display_id ? { medusa_order_display_id: order.display_id } : {}),
  ...(adminUrl ? { medusa_order_url: `${adminUrl}/orders/${order.id}` } : {}),
})

export const isOrderMetaSaved = (
  saved: Partial<OrderMeta> | null | undefined,
  meta: OrderMeta
) =>
  Object.entries(meta).every(
    ([key, value]) => saved?.[key as keyof OrderMeta] === value
  )
