import {
  createWorkflow,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { PartiallySettings } from "../lib/settings"
import { savePartiallySettingsStep } from "./steps/save-partially-settings"

export type UpdatePartiallySettingsInput = Partial<PartiallySettings>

export const updatePartiallySettingsWorkflow = createWorkflow(
  "update-partially-settings",
  function (input: UpdatePartiallySettingsInput) {
    const settings = savePartiallySettingsStep(input)

    return new WorkflowResponse(settings)
  }
)
