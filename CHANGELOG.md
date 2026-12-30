# Changelog

## Unreleased

- Completing the cart waits up to 10 seconds for a plan that was just paid to open
- Payment plan panel: unfinished attempts are hidden, and so are failed ones once a later payment succeeds. "Schedule" is now "Payments"
- README: how to retry completing the cart, how to install with pnpm, and what to do when npm can't install the plugin

## 0.1.0

First release.

- Partial.ly payment plans at checkout, through Partial.ly's hosted checkout
- Installments captured in Medusa as they're paid, through webhooks the plugin sets up
- Refunds from the order page
- Canceling a plan without refunding it, or along with its order
- Canceling the order from Partial.ly, along with its plan
- The Medusa order's ID, number, and link on its plan in Partial.ly
- Payment plan panel on orders in the Medusa Admin
- Checkout label and icon settings in the Medusa Admin
