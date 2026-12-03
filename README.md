<<<<<<< HEAD
# Dual-Market Online Bookstore

A multi-page bookstore for brand-new books and a consumer-to-consumer marketplace for pre-loved books.

## Technology

- Frontend: HTML, CSS, vanilla JavaScript, and the browser Fetch API
- Backend: Node.js and Express.js
- Database: MongoDB with Mongoose

The frontend does not use React or another frontend framework. See IMPLEMENTATION_PLAN.md for phases and docs/decisions.md for the decision log.

## Prerequisites

- Git
- Node.js 24.x and npm
- MongoDB Community Server or an Atlas development database

## Run locally

1. Start your local MongoDB service, or configure an Atlas development URI.
2. In PowerShell, from the repository root, copy the example configuration with: Copy-Item backend/.env.example backend/.env
3. Set MONGODB_URI in backend/.env if your local database differs.
4. Install dependencies with: npm --prefix backend install
5. Start the app with: npm --prefix backend run dev
6. Open http://localhost:5000. Express serves static pages from frontend/.
7. Check API/database readiness at http://localhost:5000/api/v1/health.

The same-origin setup is the default. For a separately hosted frontend in development, set FRONTEND_ORIGIN in backend/.env to its exact origin. The frontend API base path is configured by the data-api-base-url attribute in frontend/index.html.

Account features require `JWT_SECRET` to be a random value of at least 32 characters in `backend/.env`. To create a local administrator, temporarily set `ADMIN_BOOTSTRAP_EMAIL` and `ADMIN_BOOTSTRAP_PASSWORD` (12+ characters), run `npm --prefix backend run bootstrap-admin`, and remove those bootstrap settings afterward.

To populate a local development catalog, run `$env:CATALOG_SEED_CONFIRM='YES'; npm --prefix backend run seed-catalog` after checking `MONGODB_URI`. The seed command refuses production mode and remote databases unless separately enabled.

The secondhand marketplace is at `/pages/marketplace.html`. Buyers can activate seller capabilities from their profile, then manage listings at `/pages/seller-dashboard.html`. Local listing photos are saved under `frontend/uploads/listings/` and are ignored by Git; configure durable object storage before deployment.

The unified cart and checkout are available at `/pages/cart.html` and `/pages/checkout.html`. Cash on delivery works for physical books; optional Stripe Test Mode supports card payment and digital titles. Set `SHIPPING_COST_MINOR` in `backend/.env` after deciding the shipping fee. Checkout requires MongoDB replica-set mode; use a single-node local replica set and add `?replicaSet=rs0` to the URI. See [local development notes](docs/DEVELOPMENT.md) for initialization and Stripe test setup. Purchased digital books are in `/pages/library.html`.

## Repository layout

- frontend/: HTML pages, CSS, browser JavaScript, and static assets
- backend/: Express API, database connection, and server configuration
- docs/: decisions, database/API designs, workflows, and examples
- postman/: API collections and local environments

See CONTRIBUTING.md for branch, pull-request, and commit conventions.

=======
# Web-project
Dual-Market Online Bookstore
>>>>>>> 392a4b2f9d03ea5d735b5693b56c5192e511472c
