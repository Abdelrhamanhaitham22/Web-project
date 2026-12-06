# Database Design

**Status:** Phase 2 design with Phase 4–7 user, catalog, marketplace, cart, and order Mongoose models implemented. Based on PRD sections 11–12.

Database: dual_market_bookstore on MongoDB with Mongoose. Use ObjectId references, timestamps on mutable business documents, and validate references in application services because MongoDB does not enforce foreign keys.

## ERD

~~~mermaid
erDiagram
  USER ||--o{ LISTING : creates
  USER ||--o| CART : owns
  USER ||--o| WISHLIST : owns
  USER ||--o{ ORDER : places
  USER ||--o{ REVIEW : writes
  CATEGORY ||--o{ BOOK : classifies
  CATEGORY ||--o{ LISTING : classifies
  BOOK ||--o{ LISTING : may_reference
  BOOK ||--o{ REVIEW : receives
  ORDER ||--o{ PAYMENT_EVENT : receives
  USER ||--o{ AUDIT_LOG : performs
  USER {
    ObjectId _id PK
    string fullName
    string email UK
    string passwordHash
    string role
    string status
    Address[] addresses
  }
  BOOK {
    ObjectId _id PK
    ObjectId categoryId FK
    string title
    string author
    string format
    int priceMinor
    int stock
    int reservedStock
    boolean isActive
  }
  CATEGORY {
    ObjectId _id PK
    string name UK
    string slug UK
    boolean isActive
  }
  LISTING {
    ObjectId _id PK
    ObjectId sellerId FK
    ObjectId bookId FK
    ObjectId categoryId FK
    int priceMinor
    float conditionScore
    string conditionGrade
    string status
  }
  CART {
    ObjectId _id PK
    ObjectId userId FK_UK
    CartItem[] items
  }
  WISHLIST {
    ObjectId _id PK
    ObjectId userId FK_UK
    WishlistItem[] items
  }
  ORDER {
    ObjectId _id PK
    ObjectId userId FK
    string orderNumber UK
    int totalMinor
    string paymentStatus
    string orderStatus
  }
  REVIEW {
    ObjectId _id PK
    ObjectId userId FK
    ObjectId bookId FK
    ObjectId orderId FK
    int rating
  }
  PAYMENT_EVENT {
    ObjectId _id PK
    string eventId UK
    ObjectId orderId FK
    string status
  }
  AUDIT_LOG {
    ObjectId _id PK
    ObjectId actorId FK
    string action
    string resourceType
    ObjectId resourceId
  }
~~~

Cart, wishlist, and order items are embedded. Addresses are embedded in a user. Order items preserve purchase-time data so later edits to a book or listing do not rewrite order history.

## Collections

### users
- fullName required, 2–100 characters; email required, trimmed/lowercase/unique.
- passwordHash required, excluded from normal queries and all API responses. Optional phone/avatar.
- role: buyer, seller, or admin. Public registration always creates buyer. Seller accounts retain buyer purchasing permissions; admins cannot be self-assigned.
- status: active or suspended. tokenVersion defaults to 0 for session invalidation.
- addresses[] contains _id, fullName, phone, country, governorate, city, street, buildingNumber, apartmentNumber, postalCode, additionalDetails, and isDefault. All address details are required. At most one address is default.
- Mongoose timestamps. Profile APIs whitelist editable fields.

### books
Required title, author, description, language, categoryId, format, priceMinor. Optional ISBN, publisher, publicationDate. Format is physical or digital. Physical and digital editions are separate records; digital books have no physical stock.
- priceMinor is a non-negative integer in piastres (minor EGP units); never use floating-point money.
- Physical stock and reservedStock are non-negative integers; available stock = stock - reservedStock.
- images[] contains secureUrl and Cloudinary publicId.
- Optional private digitalAssetKey; never expose a permanent public download URL.
- averageRating 0–5 (default 0), reviewCount (default 0), featured (false), isActive (true), timestamps.
- Admin-only management; deactivate instead of deleting records referenced by order history.

### categories
Unique required name and slug; optional description/image; isActive defaults true; timestamps. Deactivation is rejected while active books or marketplace listings reference the category.

The Phase 4 user model and Phase 5 book/category models are implemented in `backend/models/`. Books store integer piastres, embedded image metadata, rating summaries, and separate physical stock/reserved stock. Public APIs never return image public IDs or private digital asset keys.

### listings
- sellerId required; optional bookId (a seller may list a title absent from retail catalog); required categoryId, title, author, description, positive priceMinor; optional ISBN/damageDescription; currency defaults to EGP.
- conditionDetails has 0–100 numeric cover, pages, binding, markings scores plus missingPages and severeDamage flags.
- The server calculates conditionScore and conditionGrade; frontend score is preview only.
- grade: like_new, good, fair, unacceptable. status: pending, active, rejected, reserved, sold, inactive.
- images[] required (2–6 images). Optional rejectionReason, reservationOrderId, reservedUntil, soldAt. One document represents one copy.
- Sellers may update/deactivate only eligible owned listings. Admin approval is required before public display.
- `backend/models/Listing.js` stores the server-derived score/grade, moderation status, seller/category references, and uploaded image references. Public reads expose only approved active records; private image paths remain internal.

### imageAssets
- `backend/models/ImageAsset.js` records uploader ownership, random public ID, detected content type/size, public URL, local storage path, and optional listing reference.
- Phase 6 development uploads are stored under `frontend/uploads/listings/` so Express can serve them. Production should use durable object storage/CDN and must not rely on an ephemeral app filesystem.

Condition formula: 0.25*cover + 0.35*pages + 0.25*binding + 0.15*markings. Grades: 85–100 Like New; 65–84.99 Good; 40–64.99 Fair; below 40 Unacceptable. Missing pages or severe damage always means Unacceptable.

### carts
One cart per user (unique userId). Embedded items have _id, itemType (book/listing), exactly one matching bookId/listingId, positive integer quantity, and addedAt. Physical quantity cannot exceed available stock; used listing and digital quantities equal one. Merge duplicate references. Do not persist authoritative prices or reserve stock when adding; re-read current price and availability.
- Implemented in `backend/models/Cart.js`; unique owner index and optimistic concurrency protect cart edits. Prices and availability are resolved from current book/listing records on reads and checkout.

### orders
- userId, unique orderNumber, embedded items[], shippingAddress snapshot, subtotalMinor, shippingCostMinor, totalMinor, currency (EGP).
- paymentMethod: cod or stripe. Payment and order statuses are separate.
- Optional stripeSessionId/paymentIntentId, reservationExpiresAt, cancellationReason.
- idempotencyKey unique with userId. statusHistory[] contains status, timestamp, actor, optional note.
- Each item snapshots itemType, bookId or listingId, optional sellerId, title, author, image, format, optional conditionGrade, unitPriceMinor, quantity, lineTotalMinor, fulfillmentStatus.
- Parent order status is derived from item fulfillment for multi-seller orders. Timestamps.

Order status: PENDING_PAYMENT, CONFIRMED, PROCESSING, SHIPPED, DELIVERED, COMPLETED, CANCELLED, EXPIRED. Payment status: UNPAID, PENDING, PAID, FAILED, REFUND_PENDING, REFUNDED. COD physical orders start CONFIRMED/UNPAID. Stripe orders finalize only after verified server-side payment confirmation.
- Implemented in `backend/models/Order.js`; unique order number and `(userId, idempotencyKey)` indexes protect duplicate checkout. Phase 7 COD checkout commits stock/listing changes, order creation, and cart clearing in one transaction.

### reviews (P1)
userId, bookId, verified orderId, integer rating 1–5, optional comment up to 1,000 chars, isVisible (true), timestamps. Unique (userId, bookId). Recalculate book rating/count after review changes. A qualifying used purchase may review a linked catalog book.

### wishlists (P1)
One per user (unique userId), with embedded items holding itemType, exactly one bookId/listingId, and addedAt. Prevent duplicates; wishlist does not reserve inventory.

### paymentEvents (P1 / Stripe)
Unique external eventId, orderId, eventType, status (received/processed/failed), processedAt, createdAt. Used to deduplicate webhook handling.

### auditLogs
actorId, action, resourceType, resourceId, sanitized metadata, createdAt. Never log password/hash, payment card data, JWT/CSRF tokens, or unnecessary secrets.
- Implemented as `backend/models/AuditLog.js`; admin catalog, user, listing moderation, and order-status changes write sanitized events.

## Indexes
| Collection | Index | Purpose |
|---|---|---|
| users | unique email | Authentication |
| categories | unique slug and unique name | Lookup/uniqueness |
| books | text title+author; ISBN; isActive+categoryId+priceMinor; isActive+createdAt | Search/filter/sort |
| listings | text title+author; sellerId+status; status+categoryId+priceMinor; status+conditionGrade | Search/dashboard/filter |
| carts | unique userId | One cart per user |
| wishlists | unique userId | One wishlist per user |
| orders | unique orderNumber; userId+createdAt; items.sellerId; unique userId+idempotencyKey | Lookup/history/fulfillment/idempotency |
| reviews | unique userId+bookId; bookId+createdAt | Deduplication/retrieval |
| paymentEvents | unique eventId | Webhook deduplication |

## Integrity and transaction rules
1. Checkout/payment finalization spans documents and uses MongoDB transactions. Local and production databases must support transactions (replica set or suitable Atlas deployment).
2. Conditional atomic updates prevent reservedStock exceeding stock; available stock is stock minus reservedStock.
3. A listing can be reserved only while active; only one purchase can succeed.
4. Checkout uses database prices, never browser totals. Store all amounts as integer minor currency units.
5. A scheduled cleanup releases expired reservations by updating orders and inventory/listings; deleting an order alone is insufficient.
6. Cancellation and inventory release happen exactly once. An eligible used listing can return to active after cancellation.
7. Preserve order snapshots and soft-deactivate records referenced by history.

