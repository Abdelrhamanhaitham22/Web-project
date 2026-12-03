# Frontend–Backend Integration Map

**Status:** Account flows, retail catalog, secondhand listings, and the unified COD cart/order flow are implemented in Phases 4–7. Frontend uses vanilla JavaScript fetch through frontend/js/api.js with credentials: "include". Unsafe authenticated requests attach the double-submit CSRF cookie through X-CSRF-Token. API base path is /api/v1; local development may configure an API origin in frontend/js/config.js.

| Page / area | API dependencies | Access | UI states / notes |
|---|---|---|---|
| Home | GET /books/featured, /categories | Public | Featured shelf, category links, loading and empty states |
| Books catalog | GET /books | Public | Query string mirrors search, filters/sort/page; total count, empty, loading/error and stock state |
| Book details | GET /books/:id, /books/:id/related | Public | Not found, stock/format, rating summary |
| Marketplace | GET /listings | Public | Approved/available only; query-driven filters and pagination |
| Listing details | GET /listings/:id | Public active listings | Photos/condition/defects; inactive listings return not found |
| Register | POST /auth/register | Public | Client validation + field errors; cookie session on success |
| Login | POST /auth/login, GET /auth/me | Public then authenticated | Invalid/suspended errors; session cookie; client never reads JWT |
| Profile | GET/PATCH /users/profile, /auth/change-password, /users/addresses*, /users/become-seller, /auth/logout | Authenticated | Address/default validation; seller activation; feedback; mutation requests send CSRF header |
| Cart | GET /cart, POST/PATCH/DELETE /cart* | Buyer/Seller | Live server price, stale item warning, count, empty/error |
| Checkout | POST /checkout/preview, /checkout | Buyer/Seller | Server totals, address/payment validation, duplicate-submit guard |
| Order success | GET /orders/:id | Owner | Render server status; redirect alone never proves Stripe payment |
| Order history | GET /orders | Buyer/Seller | Paginated statuses, empty/error |
| Order details | GET /orders/:id, POST /orders/:id/cancel | Owner/Admin | Item fulfillment, cancellation eligibility/confirmation |
| Wishlist (P1) | GET /wishlist, POST/DELETE /wishlist/items, DELETE /wishlist | Buyer/Seller | Sold/unavailable state; no reservation |
| Seller dashboard | GET /listings/my-listings, GET /seller/orders, PATCH /seller/orders/:orderId/items/:itemId | Seller | Own moderation states and order items; allowed fulfillment updates only |
| Create/edit listing | POST /uploads/images, /listings/calculate-condition, POST/PATCH /listings | Seller | Local image upload and previews; estimated grade; server grade authoritative; edits return to moderation |
| Cart | GET/POST/PATCH/DELETE /cart* | Buyer/Seller | Current price and availability; one used copy; server refreshes authoritative data |
| Checkout | POST /checkout/preview, POST /checkout | Buyer/Seller | Saved address, COD only; preview warnings; duplicate-submit key; Mongo transaction |
| Orders | GET /orders, GET /orders/:id, POST /orders/:id/cancel | Owner/Admin | Private snapshots, COD state, cancellation before shipping |
| Admin operations | GET /admin/dashboard, /admin/books, /admin/categories, /admin/users, /admin/listings, /admin/orders; protected mutation APIs | Admin | Catalog/users/listing/order management, moderation, status transitions, and audit events |
| Admin users | GET /admin/users, GET /admin/users/:id, PATCH status/role | Admin | Search, pagination, suspension/activation and role updates |
| Admin catalog APIs | GET /admin/books, GET /admin/categories; POST/PATCH/DELETE /books and /categories; PATCH /books/:id/stock | Admin | Protected APIs, validation, safe deactivation, stock integrity |
| Admin dashboard | /admin/dashboard, /admin/listings*, /admin/orders* | Admin | Protected page and endpoints; confirm destructive actions |
| Review moderation (P1) | GET /admin/reviews, PATCH /admin/reviews/:id/visibility | Admin | Empty/error/visibility feedback |
| Digital library (P1) | GET /library, GET /library/:bookId/download | Verified buyer/seller | Purchased digital assets only; expired/denied download state |

## Integration rules
- Backend is authoritative for identity, permissions, stock, condition grade, price, shipping, payment, and order status.
- Render untrusted text via textContent/safe DOM construction; never insert user text through unsafe innerHTML.
- Map errors[] to field errors; use retryable messages for network and server failures.
- Handle non-JSON responses, network failures, and session expiry. Do not clear a session on arbitrary errors; react only to documented auth failures.
- After authentication changes, refresh shared account state via /auth/me and cart count as appropriate.
- Preserve public catalog filters in URL query parameters; never put credentials/private data in URLs.
- On checkout/cart 409 conflicts, refresh state and ask the buyer to review changed price/availability.

