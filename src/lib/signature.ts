import { createHmac, timingSafeEqual } from "node:crypto"

export const signPartiallyPayload = (rawBody: string | Buffer, apiKey: string) =>
  createHmac("sha256", apiKey).update(rawBody).digest("hex")

export const isValidPartiallySignature = (
  rawBody: string | Buffer | undefined,
  signature: unknown,
  apiKey: string
) => {
  if (!rawBody || typeof signature !== "string") {
    return false
  }

  const expected = Buffer.from(signPartiallyPayload(rawBody, apiKey))
  const received = Buffer.from(signature.toLowerCase())

  return (
    expected.length === received.length && timingSafeEqual(expected, received)
  )
}
