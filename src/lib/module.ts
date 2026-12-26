import { MedusaContainer } from "@medusajs/framework/types"
import type PartiallyModuleService from "../modules/partially/service"
import { PARTIALLY_MODULE } from "./constants"

export const resolvePartially = (container: MedusaContainer) =>
  container.resolve<PartiallyModuleService>(PARTIALLY_MODULE)
