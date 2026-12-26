import { defineWidgetConfig } from "@medusajs/admin-sdk"
import { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types"
import { ArrowPath, ArrowUpRightOnBox } from "@medusajs/icons"
import {
  Badge,
  Button,
  Container,
  Heading,
  IconButton,
  Skeleton,
  StatusBadge,
  Text,
  toast,
  Tooltip,
  usePrompt,
} from "@medusajs/ui"
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query"
import { ComponentProps, ReactNode, useEffect } from "react"
import { Link } from "react-router-dom"
import { useReplaceCaptureAction } from "../hooks/use-replace-capture-action"
import { sdk } from "../lib/client"

type PlanEntry = { id: string; amount: number; date: string | null }

type PartiallyPlan = {
  id: string
  number: number | string | null
  status: string
  currency_code: string
  amount: number
  amount_paid: number
  amount_refunded: number
  balance: number | null
  portal_url: string | null
  can_cancel: boolean
  /** What Partial.ly has collected that Medusa hasn't captured yet. */
  uncaptured: number
  /** What the merchant can still refund from Medusa. */
  refund: { payment_id: string; amount: number } | null
  payments: (PlanEntry & { status: string })[]
  installments: PlanEntry[]
}

type BadgeColor = ComponentProps<typeof StatusBadge>["color"]

const STATUS_COLORS: Record<string, BadgeColor> = {
  open: "blue",
  paid: "green",
  collections_paid: "green",
  late: "orange",
  paused: "orange",
  pending: "orange",
  pending_payment_confirmation: "orange",
  defaulted: "red",
  collections: "red",
  canceled: "grey",
  refunded: "grey",
}

const NEEDS_ATTENTION: Record<string, string> = {
  late: "The customer missed an installment.",
  defaulted:
    "The customer stopped paying. Check the plan before you fulfill this order.",
  collections: "This plan was sent to collections.",
}

const UNCANCELED_NOTE =
  "This order is canceled, but its plan can't be canceled from Medusa. Settle the plan in Partial.ly."

const formatLabel = (value: string) => {
  const label = value.replace(/_/g, " ")
  return label.charAt(0).toUpperCase() + label.slice(1)
}

const formatDate = (value: string | null) =>
  value
    ? new Date(value).toLocaleDateString(undefined, { dateStyle: "medium" })
    : "-"

const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="text-ui-fg-subtle grid grid-cols-2 items-center px-6 py-4">
    <Text size="small" leading="compact" weight="plus">
      {label}
    </Text>
    <Text size="small" leading="compact">
      {children}
    </Text>
  </div>
)

const PartiallyPlanWidget = ({ data: order }: DetailWidgetProps<AdminOrder>) => {
  const queryClient = useQueryClient()
  const prompt = usePrompt()
  const planKey = ["partially-plan", order.id]
  // Medusa reloads the order after a refund, which then reloads the plan too.
  const refundCount = (order.payment_collections ?? [])
    .flatMap(({ payments }) => payments ?? [])
    .flatMap(({ refunds }) => refunds ?? []).length

  useReplaceCaptureAction(order)

  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [...planKey, refundCount],
    placeholderData: keepPreviousData,
    queryFn: () =>
      sdk.client.fetch<{ partially_plan: PartiallyPlan | null }>(
        `/admin/orders/${encodeURIComponent(order.id)}/partially-plan`
      ),
  })

  const { mutate: sync, isPending: isSyncing } = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ captured: number }>(
        `/admin/orders/${encodeURIComponent(order.id)}/partially-plan/sync`,
        { method: "POST" }
      ),
    onSuccess: ({ captured }) => {
      queryClient.invalidateQueries({ queryKey: planKey })
      queryClient.invalidateQueries({ queryKey: ["orders"] })
      toast.success(
        captured > 0 ? "New payments captured" : "The order is up to date"
      )
    },
    onError: (error) => {
      toast.error("Couldn't sync the payment plan", {
        description: error.message,
      })
    },
  })

  const { mutate: cancelPlan, isPending: isCanceling } = useMutation({
    mutationFn: () =>
      sdk.client.fetch<{ canceled: true }>(
        `/admin/orders/${encodeURIComponent(order.id)}/partially-plan/cancel`,
        { method: "POST" }
      ),
    onSuccess: () => {
      toast.success("Payment plan canceled")
    },
    onError: (error) => {
      toast.error("Couldn't cancel the payment plan", {
        description: error.message,
      })
    },
    // The plan may have changed in Partial.ly, which is also why canceling can fail.
    onSettled: () => queryClient.invalidateQueries({ queryKey: planKey }),
  })

  const handleCancelPlan = async () => {
    const isConfirmed = await prompt({
      title: "Cancel payment plan?",
      description:
        "The customer won't be charged again. Payments they already made aren't refunded, and the order stays open.",
      confirmText: "Cancel plan",
      cancelText: "Keep plan",
    })

    if (isConfirmed) {
      cancelPlan()
    }
  }

  const isCanceled = order.status === "canceled"
  // A canceled order's late payments are captured and refunded together, by an hourly job.
  const uncaptured = isCanceled ? 0 : (data?.partially_plan?.uncaptured ?? 0)

  // Catches up after a missed webhook, so the order never disagrees with its plan for long.
  useEffect(() => {
    if (uncaptured > 0) {
      sync()
    }
  }, [uncaptured, sync])

  const isPartially = order.payment_collections?.some((collection) =>
    collection.payments?.some(({ provider_id }) =>
      provider_id.startsWith("pp_partially_")
    )
  )

  // Most orders are paid another way, so they shouldn't flash a loading state.
  if (!data?.partially_plan && !isPartially) {
    return null
  }

  if (isPending) {
    return (
      <Container className="flex flex-col gap-y-3 px-6 py-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
      </Container>
    )
  }

  if (isError || !data.partially_plan) {
    return (
      <Container className="flex items-center justify-between px-6 py-4">
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          Couldn&apos;t load the Partial.ly payment plan.
        </Text>
        <Button size="small" variant="secondary" onClick={() => refetch()}>
          Try again
        </Button>
      </Container>
    )
  }

  const plan = data.partially_plan
  const formatAmount = (amount: number) =>
    new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: plan.currency_code,
    }).format(amount)
  const attention =
    isCanceled && ["late", "collections"].includes(plan.status)
      ? UNCANCELED_NOTE
      : NEEDS_ATTENTION[plan.status]
  const refund = !isCanceled && plan.refund?.amount ? plan.refund : null

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div className="flex items-center gap-x-3">
          <Heading level="h2">Payment plan</Heading>
          <StatusBadge color={STATUS_COLORS[plan.status] ?? "grey"}>
            {formatLabel(plan.status)}
          </StatusBadge>
        </div>
        <div className="flex items-center gap-x-2">
          <Tooltip content="Check for new payments">
            <IconButton
              size="small"
              variant="transparent"
              aria-label="Check for new payments"
              isLoading={isSyncing}
              onClick={() => sync()}
            >
              <ArrowPath />
            </IconButton>
          </Tooltip>
          {plan.portal_url && (
            <Button size="small" variant="secondary" asChild>
              <a href={plan.portal_url} target="_blank" rel="noreferrer">
                View in Partial.ly
                <ArrowUpRightOnBox />
              </a>
            </Button>
          )}
        </div>
      </div>

      {attention && (
        <div className="px-6 py-4">
          <Text size="small" leading="compact" className="text-ui-fg-error">
            {attention}
          </Text>
        </div>
      )}

      {uncaptured > 0 && (
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div className="flex flex-col gap-y-1">
            <Text size="small" leading="compact">
              {formatAmount(uncaptured)} isn&apos;t recorded in Medusa yet
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              Partial.ly has collected it. If this keeps happening, check
              Settings &gt; Partial.ly.
            </Text>
          </div>
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            isLoading={isSyncing}
            onClick={() => sync()}
          >
            Record payment
          </Button>
        </div>
      )}

      {plan.number !== null && <Row label="Plan number">{plan.number}</Row>}
      <Row label="Plan total">{formatAmount(plan.amount)}</Row>
      <Row label="Paid">{formatAmount(plan.amount_paid)}</Row>
      {plan.balance !== null && (
        <Row label="Remaining">{formatAmount(plan.balance)}</Row>
      )}
      {plan.amount_refunded > 0 && (
        <Row label="Refunded">{formatAmount(plan.amount_refunded)}</Row>
      )}

      {refund && (
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div className="flex flex-col gap-y-1">
            <Text size="small" leading="compact">
              Up to {formatAmount(refund.amount)} can be refunded
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              The refund form starts with the order total, so enter the amount
              to return.
              {plan.installments.length > 0 &&
                " Remaining installments will still be charged."}
            </Text>
          </div>
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            asChild
          >
            <Link
              to={`/orders/${order.id}/refund?paymentId=${refund.payment_id}`}
            >
              Refund
            </Link>
          </Button>
        </div>
      )}

      {!isCanceled && (plan.can_cancel || refund) && (
        <div className="flex items-center justify-between gap-x-4 px-6 py-4">
          <div className="flex flex-col gap-y-1">
            <Text size="small" leading="compact">
              {plan.can_cancel
                ? "Stop future payments"
                : "Canceling the order refunds the customer"}
            </Text>
            <Text size="small" className="text-ui-fg-subtle">
              {plan.can_cancel
                ? "Canceling the plan doesn't refund anything, and the order stays open. Canceling the order also cancels the plan, and refunds the customer."
                : "To keep the payments, leave the order open."}
            </Text>
          </div>
          {plan.can_cancel && (
            <Button
              size="small"
              variant="secondary"
              className="shrink-0"
              isLoading={isCanceling}
              onClick={handleCancelPlan}
            >
              Cancel plan
            </Button>
          )}
        </div>
      )}

      {(plan.payments.length > 0 || plan.installments.length > 0) && (
        <div className="flex flex-col gap-y-3 px-6 py-4">
          <Text size="small" leading="compact" weight="plus">
            Schedule
          </Text>
          {plan.payments.map(({ id, amount, date, status }) => (
            <ScheduleEntry
              key={id}
              date={formatDate(date)}
              amount={formatAmount(amount)}
              label={formatLabel(status)}
              color={
                status === "paid"
                  ? "green"
                  : status === "failed"
                    ? "red"
                    : "orange"
              }
            />
          ))}
          {plan.installments.map(({ id, amount, date }) => (
            <ScheduleEntry
              key={id}
              date={formatDate(date)}
              amount={formatAmount(amount)}
              // Partial.ly only charges open plans automatically.
              label={plan.status === "open" ? "Scheduled" : "Unpaid"}
              color="grey"
            />
          ))}
        </div>
      )}
    </Container>
  )
}

const ScheduleEntry = ({
  date,
  amount,
  label,
  color,
}: {
  date: string
  amount: string
  label: string
  color: ComponentProps<typeof Badge>["color"]
}) => (
  <div className="flex items-center justify-between gap-x-3">
    <Text size="small" leading="compact" className="text-ui-fg-subtle flex-1">
      {date}
    </Text>
    <Badge size="2xsmall" color={color}>
      {label}
    </Badge>
    <Text
      size="small"
      leading="compact"
      className="text-ui-fg-subtle w-24 text-end"
    >
      {amount}
    </Text>
  </div>
)

export const config = defineWidgetConfig({
  zone: "order.details",
})

export default PartiallyPlanWidget
