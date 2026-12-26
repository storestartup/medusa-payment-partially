import { defineMiddlewares } from "@medusajs/framework/http"
import { adminPartiallySettingsMiddlewares } from "./admin/partially/settings/middlewares"
import { storePartiallyMiddlewares } from "./store/partially/carts/middlewares"

export default defineMiddlewares({
  routes: [
    ...adminPartiallySettingsMiddlewares,
    ...storePartiallyMiddlewares,
    {
      matcher: "/hooks/partially",
      methods: ["POST"],
      // The signature covers the exact bytes that were sent.
      bodyParser: { preserveRawBody: true },
    },
  ],
})
