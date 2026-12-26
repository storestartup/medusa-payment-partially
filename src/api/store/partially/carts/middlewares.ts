import {
  MiddlewareRoute,
  validateAndTransformBody,
} from "@medusajs/framework/http"
import { z } from "@medusajs/framework/zod"

export const CreatePartiallyCheckoutSchema = z.strictObject({
  success_url: z.url(),
  cancel_url: z.url(),
})

export type CreatePartiallyCheckoutSchema = z.infer<
  typeof CreatePartiallyCheckoutSchema
>

export const storePartiallyMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/store/partially/carts/:id/checkout",
    methods: ["POST"],
    middlewares: [validateAndTransformBody(CreatePartiallyCheckoutSchema)],
  },
]
