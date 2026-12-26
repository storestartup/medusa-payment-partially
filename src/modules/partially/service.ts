import { MedusaService } from "@medusajs/framework/utils"
import { PartiallyClient } from "../../lib/client"
import {
  isAllowedReturnUrl,
  PartiallyOptions,
  validatePartiallyOptions,
} from "../../lib/options"
import {
  DEFAULT_PARTIALLY_SETTINGS,
  PARTIALLY_SETTINGS_ID,
  PartiallySettings,
} from "../../lib/settings"
import { isValidPartiallySignature } from "../../lib/signature"
import { GatewayPurchaseInput } from "../../lib/types"
import PartiallySetting from "./models/partially-setting"

/** Gives workflows and API routes access to Partial.ly, and stores the checkout settings. */
class PartiallyModuleService extends MedusaService({ PartiallySetting }) {
  private readonly client: PartiallyClient
  private readonly options: PartiallyOptions

  constructor(
    container: Record<string, unknown>,
    options: PartiallyOptions
  ) {
    super(container, options)
    validatePartiallyOptions(options)
    this.options = options
    this.client = new PartiallyClient(options)
  }

  async createGatewayPurchase(input: GatewayPurchaseInput) {
    return await this.client.createGatewayPurchase(input)
  }

  async retrievePlan(planId: string) {
    return await this.client.getPlan(planId)
  }

  async cancelPlan(planId: string) {
    return await this.client.cancelPlan(planId)
  }

  async deletePlan(planId: string) {
    return await this.client.deletePlan(planId)
  }

  async getSettings(): Promise<PartiallySettings> {
    const [settings] = await this.listPartiallySettings({
      id: PARTIALLY_SETTINGS_ID,
    })

    return {
      checkout_label:
        settings?.checkout_label ?? DEFAULT_PARTIALLY_SETTINGS.checkout_label,
      show_partially_icon:
        settings?.show_partially_icon ??
        DEFAULT_PARTIALLY_SETTINGS.show_partially_icon,
    }
  }

  async isAllowedReturnUrl(url: string) {
    return isAllowedReturnUrl(url, this.options.allowed_return_origins)
  }

  async isValidSignature(
    rawBody: string | Buffer | undefined,
    signature: unknown
  ) {
    return isValidPartiallySignature(rawBody, signature, this.options.api_key)
  }

  /** Medusa's own payment webhook route, which places the order if the customer never returns. */
  async getNotifyUrl(providerId: string) {
    return `${this.options.backend_url.replace(/\/+$/, "")}/hooks/payment/${providerId.replace(/^pp_/, "")}`
  }
}

export default PartiallyModuleService
