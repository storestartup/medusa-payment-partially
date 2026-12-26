import { Button, StatusBadge, Text, toast } from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { sdk } from "../lib/client"

type WebhooksResponse = {
  partially_webhooks: { status: "connected" | "missing" | "local"; url: string }
}

const WEBHOOKS_URL = "/admin/partially/webhooks"
const QUERY_KEY = ["partially-webhooks"]

const DESCRIPTIONS = {
  connected: "Payments are recorded on orders as soon as Partial.ly collects them.",
  missing:
    "Partial.ly isn't telling this store about payments, so orders can take up to six hours to update.",
  local:
    "Partial.ly can't reach this store, because the backend_url option is a local address. Orders can take up to six hours to update.",
}

export const WebhookStatus = () => {
  const queryClient = useQueryClient()
  const { data, isPending, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => sdk.client.fetch<WebhooksResponse>(WEBHOOKS_URL),
    retry: false,
  })

  const { mutate: setUp, isPending: isSettingUp } = useMutation({
    mutationFn: () =>
      sdk.client.fetch<WebhooksResponse>(WEBHOOKS_URL, { method: "POST" }),
    onSuccess: (response) => {
      queryClient.setQueryData(QUERY_KEY, response)
    },
    onError: (error) => {
      toast.error("Couldn't set up the webhooks", {
        description: error.message,
      })
    },
  })

  if (isPending) {
    return null
  }

  const status = data?.partially_webhooks.status

  return (
    <div className="grid grid-cols-2 items-center px-6 py-4">
      <Text
        size="small"
        leading="compact"
        weight="plus"
        className="text-ui-fg-subtle"
      >
        Payment updates
      </Text>
      <div className="flex items-center justify-between gap-x-4">
        <div className="flex flex-col items-start gap-y-2">
          <StatusBadge
            color={status === "connected" ? "green" : status ? "orange" : "red"}
          >
            {status === "connected"
              ? "Connected"
              : status
                ? "Not connected"
                : "Couldn't check"}
          </StatusBadge>
          <Text size="small" className="text-ui-fg-subtle break-words">
            {status ? DESCRIPTIONS[status] : error?.message}
          </Text>
        </div>
        {(status === "missing" || !status) && (
          <Button
            size="small"
            variant="secondary"
            className="shrink-0"
            isLoading={isSettingUp}
            onClick={() => setUp()}
          >
            {status ? "Connect" : "Try again"}
          </Button>
        )}
      </div>
    </div>
  )
}
