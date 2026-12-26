import { ModuleProvider, Modules } from "@medusajs/framework/utils"
import PartiallyProviderService from "./service"

export default ModuleProvider(Modules.PAYMENT, {
  services: [PartiallyProviderService],
})
