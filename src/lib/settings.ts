export const PARTIALLY_SETTINGS_ID = "partially_settings"
export const DEFAULT_CHECKOUT_LABEL = "Pay over time with Partial.ly"
export const MAX_CHECKOUT_LABEL_LENGTH = 80

export type PartiallySettings = {
  checkout_label: string | null
  show_partially_icon: boolean
}

export const DEFAULT_PARTIALLY_SETTINGS: PartiallySettings = {
  checkout_label: null,
  show_partially_icon: true,
}

/** What storefronts show, with the default label filled in. */
export const toCheckoutDisplay = (settings: PartiallySettings) => ({
  checkout_label: settings.checkout_label || DEFAULT_CHECKOUT_LABEL,
  show_partially_icon: settings.show_partially_icon,
})
