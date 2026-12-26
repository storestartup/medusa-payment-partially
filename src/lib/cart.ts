import { BigNumberInput } from "@medusajs/framework/types"
import { sumAmounts, toAmount } from "./money"
import { GatewayPurchaseInput } from "./types"

type Address = {
  first_name?: string | null
  last_name?: string | null
  phone?: string | null
  address_1?: string | null
  address_2?: string | null
  city?: string | null
  province?: string | null
  postal_code?: string | null
  country_code?: string | null
}

export type PartiallyCart = {
  id: string
  email?: string | null
  currency_code: string
  completed_at?: string | Date | null
  total: BigNumberInput
  tax_total?: BigNumberInput | null
  shipping_subtotal?: BigNumberInput | null
  discount_subtotal?: BigNumberInput | null
  credit_line_total?: BigNumberInput | null
  shipping_address?: Address | null
  billing_address?: Address | null
  shipping_methods?: ({ name?: string | null } | null)[] | null
  items?:
    | ({
        title: string
        product_title?: string | null
        variant_title?: string | null
        variant_sku?: string | null
        product_id?: string | null
        variant_id?: string | null
        thumbnail?: string | null
        quantity: BigNumberInput
        subtotal?: BigNumberInput | null
      } | null)[]
    | null
  payment_collection?: { id: string } | null
}

export const partiallyCartFields = [
  "id",
  "email",
  "currency_code",
  "completed_at",
  "total",
  "tax_total",
  "shipping_subtotal",
  "discount_subtotal",
  "credit_line_total",
  "shipping_address.*",
  "billing_address.*",
  "shipping_methods.name",
  "items.*",
  "payment_collection.id",
]

const text = (value?: string | null) => value || undefined

const line = (name: string, amount: number) =>
  amount > 0 ? { name, amount } : undefined

/**
 * Builds the plan from the server's cart. Partial.ly computes the plan total as
 * `subtotal + shipping + tax - discount`, plus any fee its offer adds, so the subtotal is derived
 * from the cart total. That way rounding can't make the plan differ from the order.
 */
export const buildGatewayPurchase = (
  cart: PartiallyCart,
  input: {
    session_id: string
    success_url: string
    cancel_url: string
    notify_url: string
  }
): GatewayPurchaseInput => {
  const currency = cart.currency_code
  const amount = (value?: BigNumberInput | null) =>
    toAmount(value ?? 0, currency)

  const total = amount(cart.total)
  const tax = amount(cart.tax_total)
  const shipping = amount(cart.shipping_subtotal)
  // Gift cards and store credit lower the total the same way a discount does.
  const discount = sumAmounts(
    [amount(cart.discount_subtotal), amount(cart.credit_line_total)],
    currency
  )

  const address = cart.shipping_address ?? cart.billing_address
  const contact = cart.billing_address ?? cart.shipping_address
  const shippingName = cart.shipping_methods
    ?.map((method) => method?.name)
    .filter(Boolean)
    .join(", ")

  return {
    integration_id: input.session_id,
    amount: total,
    subtotal: sumAmounts([total, -tax, -shipping, discount], currency),
    currency: currency.toUpperCase(),
    customer: {
      first_name: text(contact?.first_name),
      last_name: text(contact?.last_name),
      email: cart.email ?? "",
      phone: text(contact?.phone) ?? text(address?.phone),
    },
    shipto_name: text(
      [address?.first_name, address?.last_name].filter(Boolean).join(" ")
    ),
    shipto_address: text(address?.address_1),
    shipto_address2: text(address?.address_2),
    shipto_city: text(address?.city),
    shipto_state: text(address?.province),
    shipto_postal_code: text(address?.postal_code),
    shipto_country: address?.country_code?.toUpperCase(),
    meta: {
      checkout_complete_url: input.success_url,
      checkout_cancel_url: input.cancel_url,
      checkout_notify_url: input.notify_url,
      items: (cart.items ?? []).flatMap((item) => {
        if (!item) {
          return []
        }

        const quantity = toAmount(item.quantity, currency) || 1
        const itemTotal = amount(item.subtotal)

        return {
          name: [item.product_title ?? item.title, item.variant_title]
            .filter(Boolean)
            .join(" - "),
          sku: text(item.variant_sku),
          price: toAmount(itemTotal / quantity, currency),
          quantity,
          total: itemTotal,
          product_id: text(item.product_id),
          variant_id: text(item.variant_id),
          image: text(item.thumbnail),
        }
      }),
      shipping: line(shippingName || "Shipping", shipping),
      tax: line("Tax", tax),
      discount: line("Discount", discount),
    },
  }
}
