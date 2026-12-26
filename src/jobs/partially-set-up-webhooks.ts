import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { setUpPartiallyWebhooksWorkflow } from "../workflows/set-up-partially-webhooks"

/** Sets up the webhooks after an install, and again if they're removed or turned off. */
export default async function partiallySetUpWebhooksJob(
  container: MedusaContainer
) {
  try {
    await setUpPartiallyWebhooksWorkflow(container).run()
  } catch (error) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .error(`Couldn't set up the Partial.ly webhooks: ${error}`)
  }
}

export const config = {
  name: "partially-set-up-webhooks",
  schedule: "15 * * * *",
}
