import { Module } from "@medusajs/framework/utils"
import { PARTIALLY_MODULE } from "../../lib/constants"
import PartiallyModuleService from "./service"

export default Module(PARTIALLY_MODULE, {
  service: PartiallyModuleService,
})
