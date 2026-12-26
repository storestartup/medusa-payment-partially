export const PARTIALLY_MODULE = "partially"
export const PARTIALLY_IDENTIFIER = "partially"
export const PARTIALLY_PROVIDER_PREFIX = `pp_${PARTIALLY_IDENTIFIER}_`
export const DEFAULT_PARTIALLY_PROVIDER_ID = `${PARTIALLY_PROVIDER_PREFIX}partially`

/** Identifies this plugin's plans among all of the merchant's plans in Partial.ly. */
export const PARTIALLY_INTEGRATION = "medusa"

export const PARTIALLY_SIGNATURE_HEADER = "partially-signature"

export const isPartiallyProvider = (providerId?: string | null) =>
  !!providerId?.startsWith(PARTIALLY_PROVIDER_PREFIX)
