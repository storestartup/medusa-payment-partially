import { MedusaError } from "@medusajs/framework/utils"

export type PartiallyOptions = {
  /** The merchant's API key. It also signs the notifications Partial.ly sends. */
  api_key: string
  /** The offer to use when no Smart Rule picks a different one. */
  offer_id: string
  /** Defaults to `demo`, so a missing value never creates live plans. */
  environment?: "demo" | "live"
  /** The Medusa server's public URL, where Partial.ly sends checkout notifications. */
  backend_url: string
  /** Origins customers can be sent back to, such as `https://shop.example.com`. */
  allowed_return_origins: string[]
  /** Overrides the Partial.ly URL, for local development. */
  base_url?: string
}

const BASE_URLS = {
  demo: "https://demo.partial.ly",
  live: "https://partial.ly",
}

const isHttpUrl = (value: unknown) => {
  if (typeof value !== "string" || !URL.canParse(value)) {
    return false
  }

  return ["http:", "https:"].includes(new URL(value).protocol)
}

export const validatePartiallyOptions = (
  options: Partial<PartiallyOptions> = {}
) => {
  const fail = (message: string): never => {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Partial.ly plugin: ${message}`
    )
  }

  for (const key of ["api_key", "offer_id"] as const) {
    if (typeof options[key] !== "string" || !options[key]) {
      fail(`the \`${key}\` option is required`)
    }
  }

  if (!isHttpUrl(options.backend_url)) {
    fail("the `backend_url` option must be a full URL")
  }

  if (
    !Array.isArray(options.allowed_return_origins) ||
    !options.allowed_return_origins.length ||
    !options.allowed_return_origins.every(isHttpUrl)
  ) {
    fail("the `allowed_return_origins` option must list at least one full URL")
  }

  if (options.environment && !(options.environment in BASE_URLS)) {
    fail("the `environment` option must be `demo` or `live`")
  }

  if (options.base_url && !isHttpUrl(options.base_url)) {
    fail("the `base_url` option must be a full URL")
  }
}

export const resolveBaseUrl = (
  options: Pick<PartiallyOptions, "base_url" | "environment">
) =>
  (options.base_url ?? BASE_URLS[options.environment ?? "demo"]).replace(
    /\/+$/,
    ""
  )

/** Only listed origins are accepted, so checkout can't be used as an open redirect. */
export const isAllowedReturnUrl = (url: string, allowedOrigins: string[]) =>
  isHttpUrl(url) &&
  allowedOrigins.some((allowed) => new URL(allowed).origin === new URL(url).origin)
