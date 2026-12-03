# Core MVP Acceptance Runbook

Use this manual run after MongoDB is configured as a replica set and the server is running. It is a runbook, not an automated test suite. Keep sample accounts and catalog data local.

## Before the run

1. Start MongoDB replica-set mode and confirm `GET /api/v1/health` reports `database: connected`.
2. Set `JWT_SECRET` and a team-approved integer `SHIPPING_COST_MINOR` in `backend/.env`.
3. Create an admin using the one-time bootstrap command; remove bootstrap credentials afterward.
4. Create a category and a physical retail book in the admin dashboard.
5. Create two buyer accounts and one seller account; activate seller capabilities from the seller profile.

## Retail COD journey

1. Sign in as Buyer A and save a delivery address in Profile.
2. Browse the new-book catalog, add an in-stock physical book to the cart, and change its quantity.
3. Open Checkout, choose the saved address, review the server-calculated subtotal/shipping/total, and place the order with COD.
4. Confirm the order appears in Buyer A's order history as `CONFIRMED` / `UNPAID` and the book stock decreased by the ordered quantity.
5. Retry the same checkout request with its original idempotency key; it must return the existing order and must not decrement stock again.
6. Cancel the order before shipment; confirm stock returns once and the order becomes `CANCELLED`.

## Secondhand journey

1. Sign in as the seller, submit a pre-loved book with two or more photos and condition scores.
2. Confirm the server-derived grade appears in the seller dashboard and the listing starts as pending.
3. Confirm the pending listing is absent from public marketplace results.
4. Sign in as admin, approve the listing, then confirm it appears in the public marketplace with its photos, seller display name, grade, and defects.
5. Sign in as Buyer B, purchase the listing with COD, and confirm the listing disappears from public results and is marked sold.
6. Attempt a second purchase of the same listing; it must fail without creating another order.
7. Confirm the seller sees only their own order item and can advance its allowed fulfillment states.

## Permissions and interface checks

- Confirm a buyer cannot open seller/admin APIs and a seller cannot access admin APIs.
- Confirm one seller cannot edit or deactivate another seller's listing.
- Confirm an order cannot be cancelled after shipping.
- Check empty, validation, loading, server-error, and unavailable-item states.
- Check 320px mobile, tablet, and desktop widths, keyboard-only navigation, visible focus, and accessible labels.

## P1 journeys

- Save and remove new and pre-loved titles in a signed-in wishlist.
- Submit a review only after the matching order item is delivered/completed; verify moderation updates rating averages.
- Pay for a digital title using Stripe Test Mode, confirm the signed webhook changes the order to paid, then download only from the buyer's library.
- Expire or fail a Stripe session and confirm reservations are released and cart items restored.
- Confirm seller totals include only recognized sales and admin reports exclude cancelled, expired, and pending payments.

Record the MongoDB URI type (local replica set or Atlas), shipping fee, build commit, browser versions, and any failed steps with the run results. Do not mark the Phase 9 exit criteria complete until this run passes.

P1 Stripe checks require valid Stripe Test Mode credentials and a reachable webhook forwarder. The local app can run without those credentials; online payment preview reports that it is unavailable until configured.
