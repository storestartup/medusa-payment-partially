import { createStep, StepResponse } from "@medusajs/framework/workflows-sdk"
import { resolvePartially } from "../../lib/module"
import { PARTIALLY_SETTINGS_ID, PartiallySettings } from "../../lib/settings"

/** Only the settings that are passed change. */
export const savePartiallySettingsStep = createStep(
  "save-partially-settings",
  async (input: Partial<PartiallySettings>, { container }) => {
    const partially = resolvePartially(container)
    const [previous] = await partially.listPartiallySettings({
      id: PARTIALLY_SETTINGS_ID,
    })
    const data = { id: PARTIALLY_SETTINGS_ID, ...input }

    if (previous) {
      await partially.updatePartiallySettings(data)
    } else {
      await partially.createPartiallySettings(data)
    }

    return new StepResponse(await partially.getSettings(), {
      previous: previous && {
        id: previous.id,
        checkout_label: previous.checkout_label,
        show_partially_icon: previous.show_partially_icon,
      },
    })
  },
  async (saved, { container }) => {
    if (!saved) {
      return
    }

    const partially = resolvePartially(container)

    if (saved.previous) {
      await partially.updatePartiallySettings(saved.previous)
    } else {
      await partially.deletePartiallySettings(PARTIALLY_SETTINGS_ID)
    }
  }
)
