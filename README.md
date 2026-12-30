# medusa-payment-partially

Lets customers pay for Medusa orders with [Partial.ly](https://partial.ly) payment plans.

The customer picks Partial.ly at checkout and continues to Partial.ly's hosted gateway checkout, where they accept the plan and pay the down payment. The order is placed when they return, and each installment is captured in Medusa as it's paid.

## Setup

Requires Medusa 2.25.3 or later (2.x) and Node.js 22.23.4 or later.

1. Install the plugin in your Medusa application, with the package manager it uses. In a project from `create-medusa-app`, that's the `apps/backend` folder and pnpm:

   ```bash
   pnpm add medusa-payment-partially
   # or
   npm install medusa-payment-partially
   ```

   If npm stops with an `ERESOLVE` error, check the project's Medusa version. The plugin relies on a safeguard, missing in older versions, that keeps a payment the customer already made from being replaced. Upgrade Medusa rather than using `--force` or `--legacy-peer-deps`. For a new project, use `create-medusa-app`, because `medusa-starter-default` can pin an older version.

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

3. Run the plugin's migrations. Do this after every update of the plugin too:

   ```bash
   npx medusa db:migrate
   ```

4. Start Medusa. In the Medusa Admin, enable **Partially** in the payment providers of each region that should offer it.

5. Check that **Settings > Partial.ly** says **Connected**. If it doesn't, select **Connect**.

### Webhooks

Partial.ly tells Medusa about each payment through webhooks, which the plugin adds to your Partial.ly account by itself. It does this with the first Partial.ly order, and checks them every hour. Select **Connect** under **Settings > Partial.ly** to add them right away.

They send `plan_opened`, `payment_succeeded`, `plan_paid`, and `plan_canceled` to `<backend_url>/hooks/partially`. If you change `backend_url`, remove the webhooks for the old address in Partial.ly, under **Settings > Webhooks**.

If a webhook is missed, the payment is captured when someone opens the order in the Medusa Admin, or by a job that runs every six hours.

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

At `success_url`, complete the cart. Partial.ly can send the customer back a few seconds before it opens their plan, and the cart can't be completed until then. The plugin waits up to 10 seconds for the plan, so allow for a slow response. If completing the cart still fails, try again every 3 seconds for about 30 seconds:

```ts
const placeOrder = async (cartId: string) => {
  const deadline = Date.now() + 30_000

  while (true) {
    const result = await sdk.store.cart.complete(cartId).catch(() => null)

    if (result?.type === "order") {
      return result.order
    }

    if (Date.now() >= deadline) {
      return null
    }

    await new Promise((resolve) => setTimeout(resolve, 3_000))
  }
}
```

If there's still no order, tell the customer that their payment is being processed. Don't ask them to pay again. A bank debit down payment can take several days to clear. The order is placed automatically once the plan opens, as long as Partial.ly can reach `backend_url`.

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
- **Refunds:** use the **Refund** button in the order's **Payment plan** panel. Medusa's own refund menu only works once a payment is fully captured. A refund is spread over the plan's payments, newest first. It returns money that was already paid, and doesn't lower the installments that are still due.
- **Canceled plans:** use the **Cancel plan** button in the same panel to stop future payments. As in Partial.ly, nothing is refunded. The order stays open, so you can still refund it from Medusa.
- **Canceled orders:** the plan is canceled too, so the customer isn't charged again. Medusa always refunds what it captured when an order is canceled, and an order can't be refunded after that. To keep a payment, cancel only the plan.
- **Plans canceled in Partial.ly:** Partial.ly can ask Medusa to cancel the order too, which refunds the customer. An order with fulfillments stays open, because Medusa can't cancel it.

## Orders in Partial.ly

Once an order is placed, the plugin adds its ID, its number, and a link to it in the Medusa Admin to the plan in Partial.ly. The link uses `backend_url` and the admin's `path`, and is left out if the admin is disabled.

## Limits

- **Changes made in Partial.ly:** only collected payments are copied to Medusa. Refunds and defaults in Partial.ly don't change the order. Neither do cancellations, unless you choose to cancel the order too. The **Payment plan** panel always shows the plan's current status.
- **"Refunded" label:** if you refund part of an order before its plan is fully paid, Medusa shows the order's payment status as "Refunded". Only the label is wrong. The **Payment plan** panel shows the real amounts.
- **Order edits:** changing an order after it's placed doesn't change its plan.
- **Plans in collections:** Partial.ly can't cancel these. Canceling the order refunds what was paid, but the plan has to be settled in Partial.ly.
- **Cryptocurrency payments:** Partial.ly can't refund these, so they have to be returned another way. An order that includes one can't be canceled in Medusa, because Medusa refunds every captured payment first.
- **Bank debits:** the order is placed once the down payment clears, which can take several days.

## Development

```bash
npm test
npm run typecheck
npm run lint
npm run build
npx medusa plugin:publish
```

`plugin:publish` makes the plugin available to local Medusa applications, which install it with `npx medusa plugin:add medusa-payment-partially`.

To release a version, update `CHANGELOG.md`, then run `npm version patch` and `git push --follow-tags`. GitHub publishes the tag to npm.

## Support

Email [support@partial.ly](mailto:support@partial.ly).
