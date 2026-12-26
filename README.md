# medusa-payment-partially

Lets customers pay for Medusa orders with [Partial.ly](https://partial.ly) payment plans.

The customer picks Partial.ly at checkout and continues to Partial.ly's hosted gateway checkout, where they accept the plan and pay the down payment. The order is placed when they return, and each installment is captured in Medusa as it's paid.

## Setup

Requires Medusa 2.25.3.

1. Install the plugin in your Medusa application:

   ```bash
   npm install medusa-payment-partially
   ```

2. Register it in `medusa-config.ts`. The plugin and its payment provider take the same options. Keep the provider's `id` as `partially`:

   ```ts
   const partiallyOptions = {
     api_key: process.env.PARTIALLY_API_KEY,
     offer_id: process.env.PARTIALLY_OFFER_ID,
     environment: process.env.PARTIALLY_ENVIRONMENT,
     backend_url: process.env.PARTIALLY_BACKEND_URL,
     allowed_return_origins: ["https://shop.example.com"],
   }

   module.exports = defineConfig({
     // ...
     plugins: [
       { resolve: "medusa-payment-partially", options: partiallyOptions },
     ],
     modules: [
       {
         resolve: "@medusajs/medusa/payment",
         options: {
           providers: [
             {
               resolve: "medusa-payment-partially/providers/partially",
               id: "partially",
               options: partiallyOptions,
             },
           ],
         },
       },
     ],
   })
   ```

3. In the Medusa Admin, enable **Partially** in the payment providers of each region that should offer it.

4. In Partial.ly, add a webhook for all events that points to `https://<your Medusa server>/hooks/partially`. It captures installments as they're paid. Without it, installments are captured by a job that runs every six hours.

5. Run the plugin's migrations. Do this after every update of the plugin too:

   ```bash
   npx medusa db:migrate
   ```

### Options

| Option | Description |
| --- | --- |
| `api_key` | Your Partial.ly API key. It also verifies the notifications Partial.ly sends. |
| `offer_id` | The offer to use, unless one of your Smart Rules picks another. |
| `environment` | `demo` (default) or `live`. |
| `backend_url` | Your Medusa server's public URL. Partial.ly must be able to reach it. |
| `allowed_return_origins` | The storefront origins customers can be sent back to. |
| `base_url` | Overrides the Partial.ly URL, for local development. |

## Storefront

Create a payment session with the `pp_partially_partially` provider, as for any other provider. When the customer is ready to pay, request the checkout URL and redirect to it:

```ts
const { purchase_url } = await sdk.client.fetch<{ purchase_url: string }>(
  `/store/partially/carts/${cart.id}/checkout`,
  {
    method: "POST",
    body: {
      success_url: "https://shop.example.com/partially/return",
      cancel_url: "https://shop.example.com/checkout?step=payment",
    },
  }
)
```

At `success_url`, complete the cart. While a bank debit down payment is still clearing, the cart can't be completed, and the order is placed automatically once it clears.

Two error codes need their own handling:

- `partially_unavailable`: a Smart Rule hid Partial.ly for this cart. The message can be shown to the customer.
- `payment_session_already_paid`: the customer already accepted a plan for this cart. Complete the cart instead.

### Label and icon

Merchants choose the payment method's label, and whether to show the Partial.ly icon, under **Settings → Partial.ly** in the Medusa Admin. Fetch their choice to show it at checkout:

```ts
const { partially_settings } = await sdk.client.fetch<{
  partially_settings: { checkout_label: string; show_partially_icon: boolean }
}>("/store/partially/settings")
```

`checkout_label` is always set. It's "Pay over time with Partial.ly" until the merchant changes it.

## How payments are recorded

- **Fees:** a Partial.ly offer can add a fee, which makes the plan worth more than the order. Captures stop at the order total, so the fee is only visible in the plan.
- **Captures:** they're only recorded once Partial.ly has collected the money, so capturing by hand in the admin is refused. The order page shows a note in place of the **Capture payment** button.
- **Refunds:** a refund is spread over the plan's payments, newest first. It returns money that was already paid, and doesn't lower the installments that are still due. Refunds made in Partial.ly aren't copied to Medusa.
- **Canceled orders:** the plan is canceled too, so the customer isn't charged again, and what Medusa captured is refunded.

## Development

```bash
npm test
npm run lint
npm run build
npx medusa plugin:publish
```

`plugin:publish` makes the plugin available to local Medusa applications, which install it with `npx medusa plugin:add medusa-payment-partially`.
