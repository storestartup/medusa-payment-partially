import { MedusaService } from "@medusajs/framework/utils"
import { PartiallyClient } from "../../lib/client"
import {
  isAllowedReturnUrl,
  PartiallyOptions,
  validatePartiallyOptions,
} from "../../lib/options"
import { getAdminUrl, OrderMeta } from "../../lib/order-meta"
import {
  DEFAULT_PARTIALLY_SETTINGS,
  PARTIALLY_SETTINGS_ID,
  PartiallySettings,
} from "../../lib/settings"
import { getPlanState } from "../../lib/plan"
import { isValidPartiallySignature } from "../../lib/signature"
import { GatewayPurchaseInput } from "../../lib/types"
import {
  getWebhookChanges,
  getWebhookUrl,
  isLocalUrl,
  WebhookStatus,
} from "../../lib/webhooks"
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

  /** Partial.ly updates the plan shortly after it accepts or announces a cancellation. */
  async waitUntilCanceled(planId: string) {
    for (let attempt = 0; attempt < 6; attempt++) {
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, 500))
      }

      const { payment_plan: plan } = await this.client.getPlan(planId)

      if (getPlanState(plan.status) === "canceled") {
        return true
      }
    }

    return false
  }

  async deletePlan(planId: string) {
    return await this.client.deletePlan(planId)
  }

  async savePlanMeta(planId: string, meta: OrderMeta) {
    return await this.client.updatePlanMeta(planId, meta)
  }

  async getAdminUrl(config: Parameters<typeof getAdminUrl>[1]) {
    return getAdminUrl(this.options.backend_url, config)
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

  async getWebhookStatus(): Promise<WebhookStatus> {
    const url = getWebhookUrl(this.options.backend_url)

    if (this.isUnreachable()) {
      return { status: "local", url }
    }

    const { create, activate } = getWebhookChanges(
      await this.client.listWebhooks(),
      url
    )

    return {
      status: create.length || activate.length ? "missing" : "connected",
      url,
    }
  }

  /** Adds the webhooks that are missing in Partial.ly, and turns inactive ones back on. */
  async setUpWebhooks(): Promise<WebhookStatus> {
    const url = getWebhookUrl(this.options.backend_url)

    if (this.isUnreachable()) {
      return { status: "local", url }
    }

    const { create, activate } = getWebhookChanges(
      await this.client.listWebhooks(),
      url
    )

    for (const event of create) {
      await this.client.createWebhook({ url, event })
    }

    for (const id of activate) {
      await this.client.activateWebhook(id)
    }

    return { status: "connected", url }
  }

  /** A Partial.ly server set with `base_url` may run on the same computer. */
  private isUnreachable() {
    return !this.options.base_url && isLocalUrl(this.options.backend_url)
  }

  /** Medusa's own payment webhook route, which places the order if the customer never returns. */
  async getNotifyUrl(providerId: string) {
    return `${this.options.backend_url.replace(/\/+$/, "")}/hooks/payment/${providerId.replace(/^pp_/, "")}`
  }
}

export default PartiallyModuleService
