# Core Workflows and Status Rules

**Status:** Listing and COD checkout rules are implemented in Phases 6–7. Parent-order fulfillment transitions remain the documented proposal used by Phase 8 and should be confirmed by the team before production.

## Core marketplace journey

1. Admin creates a category and a new retail book.
2. Visitor can browse/search/filter the active catalog and inspect book details.
3. Buyer registers; the system assigns buyer role, hashes the password, and establishes the agreed session.
4. Buyer adds available retail and/or secondhand items to one persistent cart.
5. Buyer previews checkout; the server reads current prices and inventory and returns totals.
6. Buyer places an eligible physical order with COD. The server validates the address, user, quantities, stock, seller restrictions, and idempotency key; then atomically creates the order, reserves/commits inventory, and removes only purchased cart items.
7. A buyer activates seller capability and submits a listing with photos and condition inputs.
8. Backend calculates condition; listing starts pending. Admin checks details/photos and approves or rejects it.
9. Approved listing appears publicly. A different buyer purchases it; only one checkout can reserve the listing.
10. Buyer and admin can view appropriate order details. Seller sees only their own order items and fulfillment data.

## Listing lifecycle

| Current state | Event | Next state | Rule |
|---|---|---|---|
| New | Seller submits valid listing | pending | Backend validates data, uploads, and calculates grade |
| pending | Admin approves | active | Only eligible grade and complete listing can be approved |
| pending | Admin rejects | rejected | Store a reason for seller |
| rejected | Seller edits/resubmits | pending | **Proposed:** material correction requires another review |
| active | Seller deactivates | inactive | Only owner; listing must not be reserved/sold |
| active | Checkout reserves listing | reserved | Conditional atomic update; one buyer/order only |
| reserved | COD order confirmed | sold | Commit one-copy inventory and record soldAt |
| reserved | Stripe payment succeeds | sold | Only after verified webhook |
| reserved | Checkout expires/cancelled | active | Release exactly once if still eligible |
| sold | Later event | sold | Terminal; preserve history |

Unacceptable condition grade must block listing submission/approval. A seller cannot edit another seller's listing or buy their own listing. Public listing queries include active/approved listings only.

## Checkout and inventory sequence

1. Client sends addressId, paymentMethod, and a unique idempotencyKey; never sends authoritative prices/totals.
2. Server checks active account, cart ownership, current database prices, stock, used-listing status, own-seller restriction, shipping eligibility, and payment-method constraints.
3. Server computes integer-minor-unit subtotal, shipping, and total.
4. In a MongoDB transaction, conditionally reserve physical inventory and each used listing. Abort if any conditional update fails.
5. COD: create CONFIRMED/UNPAID order for eligible physical items and commit inventory as specified.
6. Stripe (P1): create a pending order/reservation; create Stripe Checkout session; finalize only after signature-verified webhook validates event, amount, currency, and order.
7. Remove only purchased cart items. Preserve any unrelated cart items added during checkout.
8. Repeated request with same buyer/key returns the existing result; conflicting inventory returns 409 with a safe refresh path.
9. Release reservation exactly once after eligible cancellation or expiration; restore an eligible used listing to active.

Multi-document operations require a MongoDB deployment supporting transactions. Reservation expiry needs a scheduled service that updates order, inventory, and listing state together.

## Order and fulfillment statuses

The PRD defines these order states: PENDING_PAYMENT, CONFIRMED, PROCESSING, SHIPPED, DELIVERED, COMPLETED, CANCELLED, EXPIRED. It requires separate payment state and says cancellation is allowed before relevant physical items ship.

| Transition | Initiator | Proposed guard |
|---|---|---|
| PENDING_PAYMENT → CONFIRMED | Verified payment webhook | Amount/currency/order match; never trust browser redirect |
| PENDING_PAYMENT → EXPIRED | Reservation cleanup | Payment session/reservation expired; release inventory once |
| PENDING_PAYMENT → CANCELLED | Buyer/Admin where allowed | No successful payment; release inventory once |
| CONFIRMED → PROCESSING | Admin | Order accepted for preparation |
| CONFIRMED/PROCESSING → CANCELLED | Buyer/Admin | Only before affected physical item ships; paid order starts refund process |
| PROCESSING → SHIPPED | Admin/authorized fulfillment | Physical item dispatched |
| SHIPPED → DELIVERED | Admin/authorized fulfillment | Physical item received |
| DELIVERED → COMPLETED | System/Admin | All items fulfilled |
| Any invalid transition | Any caller | Reject with 409 ORDER_STATUS_CONFLICT |

Per-item fulfillment statuses: pending, processing, shipped, delivered, completed, cancelled. Seller can update only their own items through allowed transitions. COD order payment starts UNPAID and becomes PAID only after admin records collection. Stripe payment progresses PENDING → PAID or FAILED; refunds progress REFUND_PENDING → REFUNDED after confirmation.

**Needs ratification:** precise parent-order derivation for mixed fulfillment (for example, whether parent is SHIPPED when any item ships or only when all items ship), whether buyers request cancellation per item or whole order, and which actor performs delivery transitions. The proposal is to make item status authoritative and parent status a deterministic aggregate.

## Key business invariants

- Book availability = stock − reservedStock; never negative.
- A secondhand listing is one physical copy and quantity is always one.
- Adding to cart does not reserve stock.
- Checkout prices/totals are server-derived and stored in integer minor units.
- A Stripe success URL is not proof of payment.
- A paid order is not marked refunded until provider confirmation.
- A cancellation/expiry may release inventory only once.
- Preserve order snapshots regardless of later catalog/listing edits.
- Sellers see only their own fulfillment items; buyers see only their orders; admin APIs remain server-protected.

