import { AdminOrder } from "@medusajs/framework/types"
import { useLayoutEffect } from "react"
import { useTranslation } from "react-i18next"

const ATTRIBUTE = "data-partially-capture-note"
const NOTE =
  "Partial.ly charges the customer on the payment plan's schedule. Each payment is captured here automatically."

const STYLES = `
[${ATTRIBUTE}] > * { display: none !important; }
[${ATTRIBUTE}]::before {
  content: attr(${ATTRIBUTE});
  color: var(--fg-subtle);
  font-size: 13px;
  line-height: 20px;
}
`

/** The row that offers to capture a payment has the end of the payment's ID and the button. */
const findCaptureRow = (paymentId: string, captureLabel: string) => {
  const button = [...document.querySelectorAll("button")].find(
    ({ textContent, parentElement }) =>
      textContent?.includes(captureLabel) &&
      parentElement?.textContent?.includes(`#${paymentId.slice(-7)}`)
  )

  return button?.parentElement ?? null
}

/**
 * Replaces "Capture payment" with a note in the order's payments section, for Partial.ly payments
 * only. Capturing them by hand is always refused, and suggests that it would charge the customer.
 *
 * Medusa has no supported way to change that section. This only sets an attribute on the row, so
 * React's elements stay intact, and the button simply comes back if Medusa changes its markup.
 */
export const useReplaceCaptureAction = (order: AdminOrder) => {
  const { t } = useTranslation()
  const captureLabel = t("orders.payment.capture")
  const paymentIds = (order.payment_collections ?? [])
    .flatMap(({ payments }) => payments ?? [])
    .filter(({ provider_id }) => provider_id.startsWith("pp_partially_"))
    .map(({ id }) => id)
    .join()

  useLayoutEffect(() => {
    if (!paymentIds) {
      return
    }

    const styles = document.createElement("style")
    styles.textContent = STYLES
    document.head.append(styles)

    const update = () => {
      const rows = paymentIds
        .split(",")
        .map((id) => findCaptureRow(id, captureLabel))

      document.querySelectorAll(`[${ATTRIBUTE}]`).forEach((element) => {
        if (!rows.includes(element as HTMLElement)) {
          element.removeAttribute(ATTRIBUTE)
        }
      })
      rows.forEach((row) => row?.setAttribute(ATTRIBUTE, NOTE))
    }

    // The section can render after this widget, and again whenever the order changes.
    const observer = new MutationObserver(update)
    observer.observe(document.body, { childList: true, subtree: true })
    update()

    return () => {
      observer.disconnect()
      styles.remove()
      document
        .querySelectorAll(`[${ATTRIBUTE}]`)
        .forEach((element) => element.removeAttribute(ATTRIBUTE))
    }
  }, [paymentIds, captureLabel])
}
