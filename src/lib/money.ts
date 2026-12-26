import { BigNumberInput } from "@medusajs/framework/types"
import { BigNumber } from "@medusajs/framework/utils"

/** Partial.ly and Medusa both use major units, so only the type and precision change. */
export const toAmount = (value: BigNumberInput, currency: string) =>
  roundAmount(new BigNumber(value).numeric, currency)

export const currencyDecimals = (currency: string) =>
  new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions().maximumFractionDigits ?? 2

export const roundAmount = (value: number, currency: string) => {
  const factor = 10 ** currencyDecimals(currency)
  // The epsilon keeps float sums such as 1.005 from rounding the wrong way.
  const rounded =
    Math.round((Math.abs(value) + Number.EPSILON) * factor) / factor

  return value < 0 ? -rounded : rounded
}

export const sumAmounts = (values: number[], currency: string) =>
  roundAmount(
    values.reduce((total, value) => total + value, 0),
    currency
  )
