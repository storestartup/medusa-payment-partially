import { MedusaError } from "@medusajs/framework/utils"
import { PartiallyApiError } from "./client"

/** Turns a Partial.ly failure into an error Medusa can return, without exposing the request. */
export const toMedusaError = (error: unknown, action: string) => {
  if (MedusaError.isMedusaError(error)) {
    return error as MedusaError
  }

  const message = error instanceof Error ? error.message : String(error)

  return new MedusaError(
    error instanceof PartiallyApiError && error.status === 404
      ? MedusaError.Types.NOT_FOUND
      : MedusaError.Types.UNEXPECTED_STATE,
    `${action}: ${message}`
  )
}
