import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { toMedusaError } from "../../lib/errors"
import { resolvePartially } from "../../lib/module"

/** Only adds what's missing, so a run that failed halfway is finished by the next one. */
export const setUpPartiallyWebhooksStep = createStep(
  "set-up-partially-webhooks",
  async (_: void, { container }) => {
    try {
      return new StepResponse(await resolvePartially(container).setUpWebhooks())
    } catch (error) {
      throw toMedusaError(error, "Couldn't set up the Partial.ly webhooks")
    }
  }
)
