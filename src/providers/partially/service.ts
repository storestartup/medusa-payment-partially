import {
  AuthorizePaymentInput,
  AuthorizePaymentOutput,
  CancelPaymentInput,
  CancelPaymentOutput,
  CapturePaymentInput,
  CapturePaymentOutput,
  DeletePaymentInput,
  DeletePaymentOutput,
  GetPaymentStatusInput,
  GetPaymentStatusOutput,
  InitiatePaymentInput,
  InitiatePaymentOutput,
  Logger,
  ProviderWebhookPayload,
  RefundPaymentInput,
  RefundPaymentOutput,
  RetrievePaymentInput,
  RetrievePaymentOutput,
  UpdatePaymentInput,
  UpdatePaymentOutput,
  WebhookActionResult,
} from "@medusajs/framework/types"
import {
  AbstractPaymentProvider,
  MedusaError,
  PaymentActions,
  PaymentSessionStatus,
} from "@medusajs/framework/utils"
import { PartiallyApiError, PartiallyClient } from "../../lib/client"
import {
  PARTIALLY_IDENTIFIER,
  PARTIALLY_INTEGRATION,
  PARTIALLY_SIGNATURE_HEADER,
} from "../../lib/constants"
import { toMedusaError } from "../../lib/errors"
import { roundAmount, sumAmounts, toAmount } from "../../lib/money"
import { PartiallyOptions, validatePartiallyOptions } from "../../lib/options"
import {
  allocateRefund,
  canCancelPlan,
  getCollectedAmount,
  getMedusaRefundedAmount,
  getPlanState,
  getRefundableAmount,
  hasMoneyInFlight,
  hasNonRefundablePayments,
  MEDUSA_REFUND_NOTE,
  mustSettleInPartially,
  PlanState,
} from "../../lib/plan"
import { isValidPartiallySignature } from "../../lib/signature"
import { PartiallyPaymentData, PartiallyPlanDetails } from "../../lib/types"

type InjectedDependencies = { logger: Logger }

/** Medusa locks the cart meanwhile, and storefront hosts can cut off requests that take longer. */
const OPENING_TIMEOUT_MS = 10_000
const OPENING_INTERVAL_MS = 1_000

const SESSION_STATUSES: Record<PlanState, PaymentSessionStatus> = {
  authorized: PaymentSessionStatus.AUTHORIZED,
  pending: PaymentSessionStatus.PENDING,
  canceled: PaymentSessionStatus.CANCELED,
}

class PartiallyProviderService extends AbstractPaymentProvider<PartiallyOptions> {
  static identifier = PARTIALLY_IDENTIFIER

  protected readonly logger_: Logger
  protected readonly options_: PartiallyOptions
  protected readonly client_: PartiallyClient

  static validateOptions(options: Partial<PartiallyOptions>) {
    validatePartiallyOptions(options)
  }

  constructor({ logger }: InjectedDependencies, options: PartiallyOptions) {
    super({ logger }, options)
    this.logger_ = logger
    this.options_ = options
    this.client_ = new PartiallyClient(options)
  }

  /**
   * Only registers the customer's choice. The plan is created by the checkout workflow, which reads
   * the cart on the server. The plan fields are reset here because the storefront can pass any data
   * when it creates a session.
   */
  async initiatePayment({
    data,
    context,
  }: InitiatePaymentInput): Promise<InitiatePaymentOutput> {
    const sessionId = String(data?.session_id ?? context?.idempotency_key)

    return {
      id: sessionId,
      status: PaymentSessionStatus.PENDING,
      data: {
        session_id: sessionId,
        partially_payment_plan_id: null,
        partially_purchase_url: null,
      },
    }
  }

  async updatePayment({
    data,
  }: UpdatePaymentInput): Promise<UpdatePaymentOutput> {
    return { data }
  }

  async deletePayment({
    data,
  }: DeletePaymentInput): Promise<DeletePaymentOutput> {
    const planId = getPlanId(data)

    if (!planId) {
      return { data }
    }

    try {
      await this.client_.deletePlan(planId)
      return { data }
    } catch (error) {
      if (error instanceof PartiallyApiError && error.status === 404) {
        return { data }
      }

      this.logger_.debug(
        `Partial.ly plan ${planId} wasn't deleted: ${getMessage(error)}`
      )
    }

    // The plan left checkout, so find out whether the customer has already committed to it.
    const details = await this.getPlan(planId)
    const state = getPlanState(details.payment_plan.status)

    if (state === "canceled") {
      return { data }
    }

    if (
      details.payment_plan.status === "pending" &&
      !hasMoneyInFlight(details.payments)
    ) {
      await this.cancelPlan(planId)
      return { data }
    }

    // This code stops Medusa from replacing the session, which would orphan a paid plan.
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "This cart already has a Partial.ly payment in progress",
      MedusaError.Codes.PAYMENT_SESSION_ALREADY_PAID
    )
  }

  async authorizePayment({
    data,
  }: AuthorizePaymentInput): Promise<AuthorizePaymentOutput> {
    const planId = getPlanId(data)

    if (!planId) {
      return { data, status: PaymentSessionStatus.PENDING }
    }

    const plan = await this.waitForOpenPlan(planId)

    // The plan total isn't compared, because an offer's fee can raise it above the order total.
    if (
      plan.integration !== PARTIALLY_INTEGRATION ||
      plan.integration_id !== data?.session_id
    ) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "The Partial.ly plan doesn't belong to this payment session"
      )
    }

    return { data, status: SESSION_STATUSES[getPlanState(plan.status)] }
  }

  async getPaymentStatus({
    data,
  }: GetPaymentStatusInput): Promise<GetPaymentStatusOutput> {
    const planId = getPlanId(data)

    if (!planId) {
      return { data, status: PaymentSessionStatus.PENDING }
    }

    try {
      const { payment_plan: plan } = await this.client_.getPlan(planId)
      return { data, status: SESSION_STATUSES[getPlanState(plan.status)] }
    } catch (error) {
      if (error instanceof PartiallyApiError && error.status === 404) {
        return { data, status: PaymentSessionStatus.CANCELED }
      }

      // Being unable to reach Partial.ly says nothing about the payment.
      this.logger_.warn(
        `Couldn't check Partial.ly plan ${planId}: ${getMessage(error)}`
      )
      return { data, status: PaymentSessionStatus.PENDING }
    }
  }

  /**
   * Records an installment that Partial.ly has already collected. Medusa doesn't pass the capture's
   * amount, so the sync workflow stores it on the payment first. Captures from anywhere else, such
   * as the admin's capture button, would record money that was never collected.
   */
  async capturePayment({
    data = {},
  }: CapturePaymentInput): Promise<CapturePaymentOutput> {
    const {
      pending_capture_amount: pending,
      captured_amount: captured = 0,
    } = data as PartiallyPaymentData

    if (typeof pending !== "number" || pending <= 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Capturing doesn't charge the customer. Partial.ly charges them on the payment plan's schedule, and each payment is captured automatically."
      )
    }

    const details = await this.getPlan(requirePlanId(data))
    const { currency } = details.payment_plan
    const total = sumAmounts([captured, pending], currency)

    if (roundAmount(getCollectedAmount(details) - total, currency) < 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Partial.ly hasn't collected this amount yet"
      )
    }

    return {
      data: { ...data, captured_amount: total, pending_capture_amount: null },
    }
  }

  async refundPayment({
    data = {},
    amount,
    context,
  }: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const details = await this.getPlan(requirePlanId(data))
    const { currency } = details.payment_plan
    const { refunded_amount: recorded = 0 } = data as PartiallyPaymentData
    const requested = toAmount(amount, currency)

    // Partial.ly has no idempotency keys. If an earlier attempt failed halfway, or timed out after
    // the money was sent, those refunds exist there but not here, so they count towards this one.
    const unrecorded = Math.max(
      sumAmounts([getMedusaRefundedAmount(details), -recorded], currency),
      0
    )

    await this.refund(
      details,
      Math.max(sumAmounts([requested, -unrecorded], currency), 0),
      context?.idempotency_key
    )

    return {
      data: {
        ...data,
        refunded_amount: sumAmounts([recorded, requested], currency),
      },
    }
  }

  /**
   * Medusa only cancels payments without captures. Partial.ly may have collected a down payment that
   * isn't captured in Medusa yet, so everything collected is returned.
   */
  async cancelPayment({
    data,
  }: CancelPaymentInput): Promise<CancelPaymentOutput> {
    const planId = getPlanId(data)

    if (!planId) {
      return { data }
    }

    const { payment_plan: plan } = await this.getPlan(planId)

    if (canCancelPlan(plan.status)) {
      await this.cancelPlan(planId)
    } else if (mustSettleInPartially(plan.status)) {
      this.logger_.warn(
        `Partial.ly plan ${planId} is ${plan.status}, so it can't be canceled from Medusa. Settle it in Partial.ly.`
      )
    }

    // Read again after canceling, in case an installment was collected in between.
    const details = await this.getPlan(planId)
    await this.refund(details, getRefundableAmount(details))

    if (hasNonRefundablePayments(details.payments)) {
      this.logger_.warn(
        `Partial.ly plan ${planId} has cryptocurrency payments, which Partial.ly can't refund. Return them to the customer another way.`
      )
    }

    return { data }
  }

  async retrievePayment({
    data,
  }: RetrievePaymentInput): Promise<RetrievePaymentOutput> {
    const { payment_plan: plan } = await this.getPlan(requirePlanId(data))
    return { data: { ...plan } }
  }

  /**
   * Handles the notification Partial.ly sends once, when the customer completes checkout. Later
   * installments arrive through the plugin's own `/hooks/partially` route.
   */
  async getWebhookActionAndData({
    data,
    rawData,
    headers,
  }: ProviderWebhookPayload["payload"]): Promise<WebhookActionResult> {
    if (
      !isValidPartiallySignature(
        rawData,
        headers[PARTIALLY_SIGNATURE_HEADER],
        this.options_.api_key
      )
    ) {
      this.logger_.warn("Ignored a Partial.ly notification: invalid signature")
      return { action: PaymentActions.FAILED }
    }

    const { event, payment_plan: plan } = data as {
      event?: string
      payment_plan?: Partial<PartiallyPlanDetails["payment_plan"]>
    }

    if (
      event !== "gateway_checkout_complete" ||
      plan?.integration !== PARTIALLY_INTEGRATION ||
      !plan.integration_id ||
      getPlanState(plan.status ?? "") !== "authorized"
    ) {
      return { action: PaymentActions.NOT_SUPPORTED }
    }

    return {
      action: PaymentActions.AUTHORIZED,
      // Medusa ignores the amount of an authorization. Captures come from the sync workflow.
      data: { session_id: plan.integration_id, amount: plan.amount_paid ?? 0 },
    }
  }

  private async getPlan(planId: string) {
    try {
      return await this.client_.getPlan(planId)
    } catch (error) {
      throw toMedusaError(error, "Couldn't retrieve the Partial.ly plan")
    }
  }

  /**
   * Partial.ly can send the customer back shortly before it opens the plan they just paid for. A plan
   * that waits for a bank debit has another status, so it's returned right away.
   */
  private async waitForOpenPlan(planId: string) {
    const deadline = Date.now() + OPENING_TIMEOUT_MS
    let { payment_plan: plan } = await this.getPlan(planId)

    while (
      plan.status === "checkout" &&
      Date.now() + OPENING_INTERVAL_MS <= deadline
    ) {
      await new Promise((resolve) => setTimeout(resolve, OPENING_INTERVAL_MS))
      plan = (await this.getPlan(planId)).payment_plan
    }

    return plan
  }

  private async cancelPlan(planId: string) {
    try {
      await this.client_.cancelPlan(planId)
    } catch (error) {
      throw toMedusaError(error, "Couldn't cancel the Partial.ly plan")
    }
  }

  private async refund(
    details: PartiallyPlanDetails,
    amount: number,
    reference?: string
  ) {
    const { currency } = details.payment_plan

    if (roundAmount(getRefundableAmount(details) - amount, currency) < 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        [
          `Only ${getRefundableAmount(details)} ${currency} can still be refunded on this Partial.ly plan.`,
          hasNonRefundablePayments(details.payments) &&
            "Partial.ly can't refund cryptocurrency payments.",
        ]
          .filter(Boolean)
          .join(" ")
      )
    }

    const notes = [MEDUSA_REFUND_NOTE, reference && `(${reference})`]
      .filter(Boolean)
      .join(" ")

    // One at a time, so a failure leaves a clear record of what was refunded.
    for (const allocation of allocateRefund(details, amount)) {
      try {
        await this.client_.refundPayment({ ...allocation, notes })
      } catch (error) {
        throw toMedusaError(error, "Partial.ly couldn't issue the refund")
      }
    }
  }
}

const getMessage = (error: unknown) =>
  error instanceof Error ? error.message : String(error)

const getPlanId = (data?: Record<string, unknown>) => {
  const planId = data?.partially_payment_plan_id
  return typeof planId === "string" && planId ? planId : undefined
}

const requirePlanId = (data?: Record<string, unknown>) => {
  const planId = getPlanId(data)

  if (!planId) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      "The payment has no Partial.ly plan"
    )
  }

  return planId
}

export default PartiallyProviderService
