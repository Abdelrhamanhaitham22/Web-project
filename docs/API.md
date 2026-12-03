# REST API Contract

**Status:** Phase 2 contract with Phase 4 authentication, Phase 5 catalog, Phase 6 marketplace, and Phase 7 cart/order APIs implemented. Base path: /api/v1. PRD local origin: http://localhost:5000.

Requests/responses are JSON unless the upload route specifies multipart/form-data. Authentication uses an HttpOnly session cookie and credentials included in browser requests; unsafe authenticated requests require the readable double-submit CSRF cookie in the X-CSRF-Token header and an allowed Origin. Do not expose JWTs to browser JavaScript. Authorization and resource ownership checks happen on the server.

## Common conventions
- GET reads; POST creates or performs an action; PATCH partially updates; DELETE removes/deactivates.
- Lists use page (default 1), limit (default 12, maximum 50).
- All money values are integer minor EGP units (piastres), with explicit currency.
- Single-resource success: { success: true, message: "...", data: {} }.
- List success: { success: true, data: [], pagination: { page, limit, totalItems, totalPages, hasNextPage, hasPreviousPage } }.
- Error: { success: false, message: "...", code: "...", errors: [{ field: "...", message: "..." }] }. errors may be omitted.
- 204 responses have no body.

Status codes: 200 success; 201 created; 204 no-content; 400 invalid input; 401 unauthenticated; 403 forbidden; 404 missing; 409 duplicate/inventory/idempotency conflict; 413 oversized upload; 415 unsupported media; 429 rate-limited; 500 server error; 503 temporary outage.

## Authentication and user
| Method | Path | Access | Behavior |
|---|---|---|---|
| POST | /auth/register | Public | fullName/email/password; creates buyer, sets session cookie, returns safe user |
| POST | /auth/login | Public | email/password; sets cookie; rejects invalid or suspended accounts |
| POST | /auth/logout | Authenticated | Invalidates session/token version and clears cookie |
| GET | /auth/me | Authenticated | Current safe user |
| PATCH | /auth/change-password | Authenticated | Verifies current password then updates hash |
| GET/PATCH | /users/profile | Authenticated | Read/update allowlisted own fields; role/status cannot be edited here |
| POST | /users/become-seller | Buyer | Activates seller capabilities |
| GET/POST | /users/addresses | Owner | List/create own addresses; enforce one default |
| PATCH/DELETE | /users/addresses/:id | Owner | Update/delete own address |
| PATCH | /users/addresses/:id/default | Owner | Set sole default |

Phase 4 auth uses a 7-day HS256 JWT cookie, `SameSite=Strict`, `Secure` in production, and an HttpOnly flag. Passwords use Node.js `scrypt` with a per-password random salt. Logout, password change, suspension, and role changes increment `tokenVersion`, invalidating existing sessions. Browser-origin writes are checked against the configured exact frontend origin; authenticated mutation routes also require the CSRF cookie/header pair. Login and registration share a 10-attempt/15-minute limiter per client IP. Public registration always creates a buyer. Admin creation is a separate one-time development bootstrap command.

## Catalog and categories
| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | /books | Public | Active books with filtering/search/sort/page |
| GET | /books/featured | Public | Featured active books |
| GET | /books/:id | Public | Book details |
| GET | /books/:id/related | Public | Related active books |
| POST/PATCH/DELETE | /books[/:id] | Admin | Create/update/soft-deactivate |
| PATCH | /books/:id/stock | Admin | Stock update; cannot go below reserved stock |
| GET | /categories, /categories/:id | Public | Active categories/details |
| POST/PATCH/DELETE | /categories[/:id] | Admin | Create/update/soft-deactivate; unique name/slug |

Catalog price filters (`minPrice`, `maxPrice`) are integer minor EGP units. Public book responses include only active books and safe image URLs; `availableStock` is computed as stock minus reserved stock. Book format is fixed per record, so physical and digital editions are separate records. Category deactivation is rejected while active books reference it.

Book query params: search (title/author/ISBN), category (ID or slug), minPrice, maxPrice (integer minor EGP units), format, minRating, inStock, sort, page, limit. Listing query params: search (title/author/ISBN), category, minPrice, maxPrice, condition (like_new/good/fair), sort (price_asc, price_desc, newest, oldest, condition_desc, title_asc), page, limit. Unknown/invalid values return 400. Public listing results always filter to active, admin-approved records; unacceptable listings cannot be submitted or approved.

## Marketplace and uploads
| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | /listings | Public | Approved active listings only; filters and pagination |
| GET | /listings/my-listings | Seller | Own listings including moderation statuses |
| GET | /listings/:id | Public | Active approved details only; seller sees private details through their own listings response |
| POST | /listings | Seller | Creates pending listing; backend grades condition |
| PATCH | /listings/:id | Owner | Update eligible owned listing; material edits may need reapproval |
| DELETE | /listings/:id | Owner | Deactivate eligible listing; preserve order history |
| POST | /listings/calculate-condition | Seller | Side-effect-free UI estimate; server remains authoritative on save |
| POST | /uploads/images | Seller/Admin | multipart field `images`; JPG/PNG/WebP verified by file signature, max 5 MB each and six per request; local development storage |
| DELETE | /uploads/images/:id | Owner/Admin | Delete owned, unreferenced image |

Admin moderation: GET /admin/listings; PATCH /admin/listings/:id/approve; PATCH /admin/listings/:id/reject with rejectionReason. Non-public listing records are visible to their seller through GET /listings/my-listings and to admins. Public details returns 404 for non-active listings.

## Cart, checkout, orders
| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | /cart | Buyer/Seller | Own cart, live prices/availability/warnings |
| POST | /cart/items | Buyer/Seller | itemType + matching bookId/listingId + quantity; merge duplicate; no client price |
| PATCH | /cart/items/:id | Buyer/Seller | Change quantity under current availability rules |
| DELETE | /cart/items/:id | Buyer/Seller | Remove one owned cart item |
| DELETE | /cart | Buyer/Seller | Clear own cart |
| POST | /checkout/preview | Buyer/Seller | Payment method + optional address for digital-only; server totals/warnings; no reservation/order |
| POST | /checkout | Buyer/Seller | Saved address + COD + idempotencyKey; transaction creates confirmed/unpaid physical order |
| GET | /orders | Buyer/Seller | Own paginated purchase history |
| GET | /orders/:id | Owner/Admin | Own order or authorized admin view |
| POST | /orders/:id/cancel | Owner/Admin | Cancel eligible unshipped COD order and restore inventory exactly once |
| GET | /seller/orders | Seller | Own seller-related order items only |
| PATCH | /seller/orders/:orderId/items/:itemId | Item Seller | Allowed fulfillment transition on own item only |

## Payments and P1 capabilities
| Method | Path | Access | Priority / behavior |
|---|---|---|---|
| POST | /payments/stripe/session | Buyer/Seller | Create hosted test-mode session using server prices, reserve stock/listings, associate pending order |
| POST | /payments/stripe/webhook | Stripe signature | Verify signature, deduplicate, verify amount/currency, finalize/release |
| GET | /library | Buyer/Seller | List paid digital book entitlements |
| GET | /library/:bookId/download | Verified digital purchaser | Stream private PDF after checking paid order entitlement |
| GET | /seller/dashboard | Seller | Own sales totals and pending fulfillment count |
| GET | /admin/reports/sales | Admin | Recognized sales and daily totals for the last 30 days |
| POST | /admin/orders/:id/refund | Admin | P1; initiate test refund; confirm before marking refunded |
| PATCH | /admin/orders/:id/payment | Admin, COD only | Record COD collection |
| GET | /books/:bookId/reviews | Public | P1; visible paginated reviews |
| POST | /books/:bookId/reviews | Verified purchaser | P1; 1–5 rating, one/user/book |
| PATCH/DELETE | /reviews/:id | Owner/Admin | P1; edit own or delete/moderate |
| GET | /wishlist | Buyer/Seller | P1; own wishlist |
| POST | /wishlist/items | Buyer/Seller | P1; add reference, no reservation |
| DELETE | /wishlist/items/:id or /wishlist | Owner | P1; remove/clear |
| GET | /library | Buyer/Seller | P1; purchased digital entitlements |
| GET | /library/:bookId/download | Verified digital purchaser | P1; short-lived authorized access only |

## Administration
| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | /admin/dashboard | Admin | Platform stats |
| GET | /admin/users | Admin | Search/filter role/status, paginated |
| GET | /admin/users/:id | Admin | Safe user data only |
| PATCH | /admin/users/:id/status | Admin | Activate/suspend |
| PATCH | /admin/users/:id/role | Admin | Allowed role changes, audit |
| GET | /admin/books, /admin/categories | Admin | Include inactive inventory/categories |
| GET | /admin/listings | Admin | Filter moderation/availability status |
| PATCH | /admin/listings/:id/approve | Admin | Approve eligible listing |
| PATCH | /admin/listings/:id/reject | Admin | Reject with reason |
| GET | /admin/orders | Admin | Search/filter all orders |
| PATCH | /admin/orders/:id/status | Admin | Enforce transitions |
| GET | /admin/reviews | Admin | P1 moderation |
| PATCH | /admin/reviews/:id/visibility | Admin | P1 show/hide review |
| GET | /admin/reports/sales | Admin | P1 reporting |

Register static routes such as /listings/my-listings before /listings/:id.

## Contract questions to settle before affected implementation
1. Stripe shape: PRD lists POST /checkout and POST /payments/stripe/session, while flow says session creation precedes payment finalization. Recommended split: checkout creates pending order/reservation; stripe/session returns hosted URL; verified webhook finalizes. Confirm before Stripe work.
2. CSRF issuance: Phase 4 uses a random readable cookie plus matching X-CSRF-Token header and exact Origin validation as a provisional implementation. Ratify this approach before production deployment.
3. Seller activation: PRD says buyer activates seller capabilities and schema shows one role enum. Draft assumes seller retains buyer permissions; confirm role versus capability field.
4. Idempotency: draft unique (userId, idempotencyKey); confirm retention/expiry policy.
5. Parent order status: item fulfillment is authoritative; confirm aggregation/transitions for mixed multi-seller orders.
6. Production image storage lifecycle: Phase 6 local uploads are stored on disk; production deployment must configure durable object storage and orphan cleanup.
7. Exact address validation constraints need agreement.

