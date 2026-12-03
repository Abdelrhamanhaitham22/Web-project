# Shared API Examples

**Status:** Shared API examples; authentication, retail catalog, listing, and COD checkout flows are implemented in Phases 4–7. IDs and content are illustrative. Monetary values ending in Minor are integer piastres (minor EGP units).

## Error response

~~~json
{
  "success": false,
  "message": "Validation failed",
  "code": "VALIDATION_ERROR",
  "errors": [{ "field": "email", "message": "Enter a valid email address" }]
}
~~~

## Paginated catalog

GET /api/v1/books?search=habits&category=self-development&format=physical&page=1&limit=12

~~~json
{
  "success": true,
  "data": [{
    "id": "507f1f77bcf86cd799439012",
    "title": "Atomic Habits",
    "author": "James Clear",
    "category": { "id": "507f1f77bcf86cd799439020", "name": "Self-Development", "slug": "self-development" },
    "format": "physical",
    "priceMinor": 35000,
    "currency": "EGP",
    "availableStock": 8,
    "averageRating": 4.7,
    "reviewCount": 24,
    "image": { "secureUrl": "https://images.example.test/atomic.webp", "alt": "Atomic Habits cover" }
  }],
  "pagination": {
    "page": 1, "limit": 12, "totalItems": 1, "totalPages": 1,
    "hasNextPage": false, "hasPreviousPage": false
  }
}
~~~

## Admin book creation

`POST /api/v1/books` (admin session cookie + CSRF header)

~~~json
{
  "title": "A Sample Book",
  "author": "Example Author",
  "description": "A short description for the catalog.",
  "language": "English",
  "categoryId": "507f1f77bcf86cd799439020",
  "format": "physical",
  "priceMinor": 18500,
  "stock": 12,
  "isbn": "9780000000100",
  "publisher": "Chapter House Press",
  "featured": true
}
~~~

`POST /api/v1/categories` (admin session cookie + CSRF header)

~~~json
{
  "name": "Fiction",
  "slug": "fiction",
  "description": "Novels, short stories, and imagined worlds."
}
~~~

## Registration

POST /api/v1/auth/register

~~~json
{
  "fullName": "Example Reader",
  "email": "reader@example.test",
  "password": "ExamplePass123!"
}
~~~

201 Created; server sets an HttpOnly cookie. Never return a token or password hash in JSON.

~~~json
{
  "success": true,
  "message": "Registration successful",
  "data": {
    "user": {
      "id": "507f1f77bcf86cd799439011",
      "fullName": "Example Reader",
      "email": "reader@example.test",
      "role": "buyer",
      "status": "active"
    }
  }
}
~~~

## Add cart items

POST /api/v1/cart/items

Retail: { "itemType": "book", "bookId": "507f1f77bcf86cd799439012", "quantity": 2 }

Secondhand: { "itemType": "listing", "listingId": "507f1f77bcf86cd799439013", "quantity": 1 }

No client price is accepted. Example cart response:

~~~json
{
  "success": true,
  "data": {
    "items": [{
      "id": "507f1f77bcf86cd799439030",
      "itemType": "book",
      "itemId": "507f1f77bcf86cd799439012",
      "title": "Atomic Habits",
      "quantity": 2,
      "unitPriceMinor": 35000,
      "lineTotalMinor": 70000,
      "available": true,
      "availableStock": 8
    }],
    "subtotalMinor": 70000,
    "currency": "EGP",
    "itemCount": 2
  }
}
~~~

## Checkout preview

POST /api/v1/checkout/preview

~~~json
{ "addressId": "507f1f77bcf86cd799439014", "paymentMethod": "cod" }
~~~

~~~json
{
  "success": true,
  "data": {
    "items": [
      { "itemType": "book", "title": "Atomic Habits", "quantity": 2, "unitPriceMinor": 35000, "lineTotalMinor": 70000 },
      { "itemType": "listing", "title": "The Psychology of Money", "quantity": 1, "unitPriceMinor": 15000, "lineTotalMinor": 15000 }
    ],
    "subtotalMinor": 85000,
    "shippingCostMinor": 5000,
    "totalMinor": 90000,
    "currency": "EGP",
    "paymentMethod": "cod",
    "warnings": []
  }
}
~~~

Shipping is illustrative; actual fee rules remain to be confirmed. Backend recalculates at order creation.

## COD checkout

POST /api/v1/checkout

~~~json
{
  "addressId": "507f1f77bcf86cd799439014",
  "paymentMethod": "cod",
  "idempotencyKey": "checkout-example-001"
}
~~~

~~~json
{
  "success": true,
  "message": "Order created successfully.",
  "data": {
    "order": {
      "id": "507f1f77bcf86cd799439015",
      "orderNumber": "CC-20261203-9B7AC204",
      "status": "CONFIRMED",
      "paymentStatus": "UNPAID",
      "paymentMethod": "cod",
      "subtotalMinor": 85000,
      "shippingCostMinor": 0,
      "totalMinor": 85000,
      "currency": "EGP",
      "items": []
    }
  }
}
~~~

Server re-reads cart prices and stock, validates address/account, and commits inventory changes with the order and cart clear in a MongoDB transaction. If availability changed, return 409 INVENTORY_CONFLICT and require a fresh cart/preview. Shipping is configured with SHIPPING_COST_MINOR; the default is zero pending team confirmation. Checkout requires replica-set transactions.

## Listing image upload and marketplace listing

`POST /api/v1/uploads/images` uses multipart/form-data with one to six `images` fields. Each accepted image is signature-checked JPG, PNG, or WebP up to 5 MB. The response returns an `assetId` that the seller includes when submitting a listing.

`POST /api/v1/listings` (seller session + CSRF header)

~~~json
{
  "title": "The Psychology of Money",
  "author": "Morgan Housel",
  "description": "A gently read copy with clean pages.",
  "categoryId": "507f1f77bcf86cd799439020",
  "priceMinor": 15000,
  "conditionDetails": {
    "cover": 80,
    "pages": 90,
    "binding": 75,
    "markings": 95,
    "missingPages": false,
    "severeDamage": false
  },
  "damageDescription": "Light shelf wear on the cover.",
  "images": [
    { "assetId": "507f1f77bcf86cd799439041", "alt": "Front cover" },
    { "assetId": "507f1f77bcf86cd799439042", "alt": "Inside pages" }
  ]
}
~~~

The server returns a pending listing and computes its score/grade. Admin approval is required before it appears in GET /api/v1/listings.

## Public marketplace listing

GET /api/v1/listings?condition=good&sort=newest&page=1&limit=12

~~~json
{
  "success": true,
  "data": [{
    "id": "507f1f77bcf86cd799439013",
    "title": "The Psychology of Money",
    "author": "Morgan Housel",
    "priceMinor": 15000,
    "currency": "EGP",
    "conditionGrade": "good",
    "conditionScore": 78.5,
    "status": "active",
    "seller": { "id": "507f1f77bcf86cd799439021", "displayName": "Reader A" },
    "images": [
      { "secureUrl": "https://images.example.test/front.webp", "alt": "Front cover" },
      { "secureUrl": "https://images.example.test/pages.webp", "alt": "Inside pages" }
    ]
  }],
  "pagination": {
    "page": 1, "limit": 12, "totalItems": 1, "totalPages": 1,
    "hasNextPage": false, "hasPreviousPage": false
  }
}
~~~

