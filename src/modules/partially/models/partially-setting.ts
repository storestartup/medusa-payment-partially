import { model } from "@medusajs/framework/utils"

/** How Partial.ly appears at checkout. There's a single row, created on the first save. */
const PartiallySetting = model.define("partially_setting", {
  id: model.id().primaryKey(),
  /** The default label is used while this is empty. */
  checkout_label: model.text().nullable(),
  show_partially_icon: model.boolean().default(true),
})

export default PartiallySetting
