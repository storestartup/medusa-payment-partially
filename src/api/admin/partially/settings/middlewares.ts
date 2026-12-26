import {
  MiddlewareRoute,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"
import { MAX_CHECKOUT_LABEL_LENGTH } from "../../../../lib/settings"

export const UpdatePartiallySettingsSchema = z.strictObject({
  /** An empty label goes back to the default. */
  checkout_label: z
    .string()
    .trim()
    .max(MAX_CHECKOUT_LABEL_LENGTH)
    .nullable()
    .transform((label) => label || null)
    .optional(),
  show_partially_icon: z.boolean().optional(),
})

export type UpdatePartiallySettingsSchema = z.infer<
  typeof UpdatePartiallySettingsSchema
>

export const adminPartiallySettingsMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/admin/partially/settings",
    methods: ["POST"],
    middlewares: [validateAndTransformBody(UpdatePartiallySettingsSchema)],
  },
]
