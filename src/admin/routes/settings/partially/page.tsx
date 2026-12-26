import { defineRouteConfig } from "@medusajs/admin-sdk"
import { Calendar } from "@medusajs/icons"
import {
  Button,
  Container,
  Drawer,
  Heading,
  Hint,
  Input,
  Label,
  Skeleton,
  Switch,
  Text,
  toast,
} from "@medusajs/ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { FormEvent, useState } from "react"
import { PartiallyIcon } from "../../../components/partially-icon"
import { WebhookStatus } from "../../../components/webhook-status"
import { sdk } from "../../../lib/client"

type Settings = { checkout_label: string | null; show_partially_icon: boolean }

type SettingsResponse = {
  partially_settings: Settings
  default_checkout_label: string
}

const SETTINGS_URL = "/admin/partially/settings"
const QUERY_KEY = ["partially-settings"]
const MAX_LABEL_LENGTH = 80

const CheckoutPreview = ({
  label,
  showIcon,
}: {
  label: string
  showIcon: boolean
}) => (
  <div className="border-ui-border-base bg-ui-bg-base flex items-center justify-between gap-x-4 rounded-lg border px-4 py-3">
    <Text size="small" leading="compact" className="min-w-0 break-words">
      {label}
    </Text>
    <span className="shrink-0">
      {showIcon ? <PartiallyIcon /> : <Calendar />}
    </span>
  </div>
)

const EditSettingsForm = ({
  settings,
  defaultLabel,
  onSaved,
}: {
  settings: Settings
  defaultLabel: string
  onSaved: () => void
}) => {
  const queryClient = useQueryClient()
  const [label, setLabel] = useState(settings.checkout_label ?? "")
  const [showIcon, setShowIcon] = useState(settings.show_partially_icon)

  const { mutate, isPending } = useMutation({
    mutationFn: (body: Settings) =>
      sdk.client.fetch<SettingsResponse>(SETTINGS_URL, {
        method: "POST",
        body,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: QUERY_KEY })
      toast.success("Partial.ly settings saved")
      onSaved()
    },
    onError: (error) => {
      toast.error("Couldn't save the settings", { description: error.message })
    },
  })

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    mutate({
      checkout_label: label.trim() || null,
      show_partially_icon: showIcon,
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-1 flex-col overflow-hidden"
    >
      <Drawer.Body className="flex flex-1 flex-col gap-y-6 overflow-auto p-6">
        <div className="flex flex-col gap-y-2">
          <Label size="small" weight="plus" htmlFor="partially-label">
            Label
          </Label>
          <Input
            id="partially-label"
            value={label}
            maxLength={MAX_LABEL_LENGTH}
            placeholder={defaultLabel}
            onChange={(event) => setLabel(event.target.value)}
          />
          <Hint>Leave this empty to use the default label.</Hint>
        </div>
        <div className="flex items-start justify-between gap-x-4">
          <div className="flex flex-col gap-y-1">
            <Label size="small" weight="plus" htmlFor="partially-icon">
              Show the Partial.ly icon
            </Label>
            <Hint>When this is off, a calendar icon is shown.</Hint>
          </div>
          <Switch
            id="partially-icon"
            checked={showIcon}
            onCheckedChange={setShowIcon}
          />
        </div>
        <div className="flex flex-col gap-y-2">
          <Text size="small" leading="compact" weight="plus">
            Preview
          </Text>
          <CheckoutPreview
            label={label.trim() || defaultLabel}
            showIcon={showIcon}
          />
        </div>
      </Drawer.Body>
      <Drawer.Footer>
        <Drawer.Close asChild>
          <Button size="small" variant="secondary" disabled={isPending}>
            Cancel
          </Button>
        </Drawer.Close>
        <Button size="small" type="submit" isLoading={isPending}>
          Save
        </Button>
      </Drawer.Footer>
    </form>
  )
}

const PartiallySettingsPage = () => {
  const [isEditing, setIsEditing] = useState(false)
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => sdk.client.fetch<SettingsResponse>(SETTINGS_URL),
  })

  if (isPending) {
    return (
      <Container className="flex flex-col gap-y-3 px-6 py-4">
        <Skeleton className="h-6 w-40" />
        <Skeleton className="h-4 w-full" />
      </Container>
    )
  }

  if (isError) {
    return (
      <Container className="flex items-center justify-between px-6 py-4">
        <Text size="small" leading="compact" className="text-ui-fg-subtle">
          Couldn&apos;t load the Partial.ly settings.
        </Text>
        <Button size="small" variant="secondary" onClick={() => refetch()}>
          Try again
        </Button>
      </Container>
    )
  }

  const { partially_settings: settings, default_checkout_label } = data

  return (
    <Container className="divide-y p-0">
      <div className="flex items-center justify-between px-6 py-4">
        <div>
          <Heading>Partial.ly</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            Choose how Partial.ly appears at checkout, and check its connection
          </Text>
        </div>
        <Button
          size="small"
          variant="secondary"
          onClick={() => setIsEditing(true)}
        >
          Edit
        </Button>
      </div>
      <div className="grid grid-cols-2 items-center px-6 py-4">
        <Text
          size="small"
          leading="compact"
          weight="plus"
          className="text-ui-fg-subtle"
        >
          Payment method
        </Text>
        <CheckoutPreview
          label={settings.checkout_label ?? default_checkout_label}
          showIcon={settings.show_partially_icon}
        />
      </div>

      <WebhookStatus />

      <Drawer open={isEditing} onOpenChange={setIsEditing}>
        <Drawer.Content>
          <Drawer.Header>
            <Drawer.Title>Edit checkout appearance</Drawer.Title>
          </Drawer.Header>
          <EditSettingsForm
            settings={settings}
            defaultLabel={default_checkout_label}
            onSaved={() => setIsEditing(false)}
          />
        </Drawer.Content>
      </Drawer>
    </Container>
  )
}

export const config = defineRouteConfig({
  label: "Partial.ly",
})

export const handle = {
  breadcrumb: () => "Partial.ly",
}

export default PartiallySettingsPage
