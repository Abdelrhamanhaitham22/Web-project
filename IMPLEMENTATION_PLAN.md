# Dual-Market Online Bookstore — Implementation Plan

This plan translates the project PRD into phases that can be built and reviewed incrementally. The project starts from a clean implementation and uses:

- **Frontend:** HTML5, CSS3, vanilla JavaScript, and the Fetch API
- **Backend:** Node.js and Express.js
- **Database:** MongoDB with Mongoose
- **Supporting services:** JWT authentication, Node.js `scrypt` password hashing, Multer, Cloudinary, and Stripe Test Mode where applicable

The first delivery target is the core end-to-end marketplace workflow. Optional and P1 features follow after that workflow is stable.

## Phase 0 — Confirm scope and project decisions

**Purpose:** Resolve decisions that affect the database, API contract, security, or MVP before implementation begins.

### Work items

- [x] Map the PRD's core MVP and P1 feature lists into a working scope baseline.
- [x] Record the PRD's authentication proposal, grading formula, shipping approach, payment scope, digital-book priority, team roles, and clean-start direction in `docs/decisions.md`.
- [x] Record the condition formula and thresholds: cover 25%, pages 35%, binding 25%, absence of markings 15%; Like New 85–100, Good 65–84.99, Fair 40–64.99, Unacceptable below 40 or when severe damage/missing pages apply.
- [x] Map Person 1–5 responsibilities from the PRD. Actual names are not present in the source.
- [x] Keep the existing React implementation untouched until Phase 1 defines the clean rebuild/repository step.
- [ ] Team ratifies the proposed authentication and CSRF approach.
- [ ] Team ratifies the P0/P1 boundary, including deferring digital books and Stripe from the core MVP.
- [ ] Team confirms shipping eligibility and fee rules; the EGP 50 wireframe example is not treated as a fixed price.
- [ ] Fill in actual names for the five role owners before parallel implementation.

### Deliverables

- Confirmed MVP scope and feature priority list
- Decision log at `docs/decisions.md`
- Named ownership and a contact/review path for shared decisions

### Exit criteria

The PRD-derived decisions and working defaults are documented in `docs/decisions.md`. The remaining team ratifications are explicitly listed there; Phase 0 is ready for review, and implementation should use the baseline while treating those items as provisional until the team confirms them.

---

## Phase 1 — Repository and collaboration setup

**Purpose:** Establish a clean, reproducible development workspace.

### Work items

- [x] Initialize the Git repository and create `frontend/`, `backend/`, `docs/`, and `postman/` directories.
- [x] Document the `main`/`develop` model, feature branch naming, pull-request review, and commit conventions.
- [x] Add root project documentation and `.gitignore`; keep credentials and secrets out of version control.
- [x] Add the backend `.env.example`. The static vanilla frontend has no build-time environment file; its API base URL will be configured in JavaScript during Phase 3.
- [x] Set the supported Node.js major version to 24 in `.nvmrc`.
- [ ] Configure the hosted repository remote and branch protection when the team provides/creates the GitHub repository.
- [ ] Add the first commit and materialize `main`/`develop` refs using a real team Git identity; the current Git identity is a template placeholder.

### Deliverables

- Clean repository structure
- `README.md` with prerequisites and setup instructions
- `.gitignore` and `.env.example` files
- Branching and pull-request workflow

### Exit criteria

A team member can understand the folder layout and workflow and create a local feature branch. The local repository is initialized on `develop`; its hosted remote, first authored commit, and branch protections remain to be configured. Runtime dependencies and app start commands are added in Phase 3, when the applications are scaffolded.

---

## Phase 2 — System design, data model, and API contract

**Purpose:** Align frontend and backend work around shared data and interface definitions.

### Work items

- [x] Draft the ERD and collection definitions for users, books, categories, listings, carts, orders, reviews, wishlists, payment events, and audit logs in `docs/Database.md`.
- [x] Document required fields, enums, ownership rules, indexes, uniqueness, and transaction/inventory invariants.
- [x] Draft endpoint catalog, response/error/pagination conventions, access levels, and status codes in `docs/API.md`.
- [x] Map pages and user actions to endpoints in `docs/Integration.md`.
- [x] Document core user journeys, listing lifecycle, and proposed order/fulfillment transitions in `docs/Workflows.md`.
- [x] Document checkout/marketplace integration rules and shared example payloads in `docs/API_EXAMPLES.md`.
- [ ] Team reviews and agrees on the schema, API contract, and unresolved contract questions.

### Deliverables

- `docs/Database.md` with Mermaid ERD
- `docs/API.md`
- `docs/Integration.md` frontend-to-backend integration matrix
- `docs/Workflows.md` core journeys and status proposals
- `docs/API_EXAMPLES.md` shared mock requests/responses

### Exit criteria

The shared design documents are drafted. Phase 2 is ready for team review; feature implementation should wait until owners agree on schemas, endpoint contracts, permissions, and unresolved checkout/auth/listing rules.

---

## Phase 3 — Application foundations

**Purpose:** Build the shared technical foundation for both applications.

### Backend work

- [x] Create Express application and server entry points.
- [x] Configure environment loading, MongoDB connection, request logging, security headers, CORS, and rate limiting.
- [x] Add centralized validation and error-handling patterns plus shared response helpers.
- [x] Add MongoDB health/readiness endpoint and document seed/admin bootstrap policy in `docs/DEVELOPMENT.md`.

### Frontend work

- [x] Build the multi-page HTML shell and shared CSS foundation.
- [x] Add design tokens, global styles, responsive layout rules, and reusable page patterns.
- [x] Create reusable navbar/footer, book/listing cards, form styles, loading/notification/empty/error states, and accessible confirmation dialog.
- [x] Build a centralized Fetch API helper and JavaScript utilities.

### Deliverables

- Frontend shell served by Express and a configured Express API
- MongoDB connection module with environment-based local configuration
- Shared styling, UI components, request-validation, error, and response utilities
- Health endpoint and seed/admin bootstrap instructions

### Exit criteria

The apps run using documented commands when a configured MongoDB instance is available; the frontend shell is served by Express, the Fetch helper uses the shared API contract, and health reports database readiness. Feature schemas and seed data are added in the phases that introduce those models.

---

## Phase 4 — Authentication, profiles, and permissions

**Purpose:** Implement account creation and secure role-based access.

### Work items

- [x] Implement registration, login, logout, password hashing, and authentication middleware.
- [x] Implement profile updates, password changes, shipping-address management, and seller activation.
- [x] Enforce buyer, seller, and admin permissions on the server.
- [x] Implement admin user search and account suspension/activation/role management.
- [x] Build `register.html`, `login.html`, and `profile.html` with client-side validation and server-error handling.
- [x] Ensure public registration cannot create an administrator account; add a separate development-only bootstrap command.
- [ ] Team reviews the provisional cookie, CSRF, password hashing, and account role decisions before production deployment.

### Exit criteria

Valid users can register and log in; invalid or duplicate accounts are rejected; protected endpoints enforce roles; suspended accounts cannot use protected operations.

**Implementation note:** Phase 4 endpoints and pages are present. Runtime verification still requires a configured MongoDB instance and a generated local JWT secret. The Phase 0 authentication and seller role decisions remain provisional pending team review.

---

## Phase 5 — New-book retail and public catalog

**Purpose:** Support retail inventory management and public discovery of new books.

### Work items

- [x] Implement category and new-book schemas, APIs, validation, search, sorting, filtering, and pagination.
- [x] Implement admin book and category create, update, deactivate, and stock-management actions.
- [x] Build the home page, new-books catalog, and book-details pages.
- [x] Support search by title, author, or ISBN; category, price, format, availability, and rating filters; sorting and URL query parameters.
- [x] Add loading, empty, unavailable, and API-error states.
- [x] Add an idempotent sample catalog seed command guarded against accidental production/remote use.

### Pages

- `index.html`
- `pages/books.html`
- `pages/book-details.html`

### Exit criteria

An admin-created book appears in the public catalog; catalog queries and pagination return correct results; availability and stock are reflected accurately.

**Implementation note:** Phase 5 models, APIs, and pages are present. Live persistence and admin-created catalog verification require the configured MongoDB instance and an administrator account. The admin UI for these endpoints is scheduled for Phase 8.

---

## Phase 6 — Secondhand marketplace and condition grading

**Purpose:** Let sellers submit books and admins moderate listings before publication.

### Work items

- [x] Implement listing creation, editing, ownership checks, local image validation/upload, and deletion/deactivation rules.
- [x] Implement the agreed server-side condition-grading algorithm.
- [x] Implement listing search, filters, sorting, pagination, approval/rejection APIs, rejection reasons, and availability status.
- [x] Build marketplace and listing-detail pages with actual listing photos, seller information, condition badges, and defects.
- [x] Build seller dashboard and listing create/edit forms with image previews and condition estimate.
- [x] Ensure only approved, available listings are public.

### Pages

- `pages/marketplace.html`
- `pages/listing-details.html`
- `pages/seller-dashboard.html`
- `pages/create-listing.html`
- `pages/edit-listing.html`

### Exit criteria

A seller can submit and manage their own listing; the backend calculates the authoritative grade; an admin can approve/reject; only approved listings appear in the marketplace.

**Implementation note:** Phase 6 seller pages, listing/image models, upload validation, grading, public filters/details, seller CRUD, and protected admin moderation APIs are implemented. Admin moderation UI remains in Phase 8. Image uploads currently use local disk for development; durable object storage is needed before production. Live persistence requires a configured MongoDB instance and seller/admin accounts.

---

## Phase 7 — Unified cart, checkout, and COD orders

**Purpose:** Deliver the core buying workflow across both markets.

### Work items

- [x] Implement a persistent cart containing retail books and secondhand listings.
- [x] Validate current prices, stock, user eligibility, listing ownership, and quantities on the server.
- [x] Enforce quantity one for each used listing and prevent sellers purchasing their own listings.
- [x] Calculate authoritative subtotal, configurable shipping, and total server-side.
- [x] Implement transactional inventory updates, duplicate checkout protection, and safe cart updates.
- [x] Implement COD checkout for eligible physical orders, order creation/history/details, and cancellation rules.
- [x] Build cart, checkout, order success, order history, and order details pages.

### Pages

- `pages/cart.html`
- `pages/checkout.html`
- `pages/order-success.html`
- `pages/orders.html`
- `pages/order-details.html`

### Exit criteria

A buyer can place an order for a retail book, a used listing, or a mixed cart. Repeated requests, stale prices, out-of-stock inventory, and simultaneous attempts to buy the same used book do not create inconsistent orders or inventory.

**Implementation note:** Phase 7 cart, COD checkout, transactional stock/listing changes, order snapshots, idempotency, history/details, and pre-shipment cancellation are implemented. MongoDB must run as a replica set for transaction-based checkout; local database setup and end-to-end execution are intentionally deferred until the implementation phases are complete. Set `SHIPPING_COST_MINOR` after the team confirms the fee.

---

## Phase 8 — Admin and seller operations

**Purpose:** Complete day-to-day operational interfaces for the marketplace.

### Work items

- [x] Build admin dashboard statistics and management for books, categories, users, listings, and orders.
- [x] Implement valid order-status transitions and admin fulfillment updates.
- [x] Show seller listing moderation state and related seller order items.
- [x] Enforce dashboard permissions on backend APIs.
- [x] Add confirmation prompts and audit records for administrative changes.

### Pages

- `pages/admin-dashboard.html`
- Complete `pages/seller-dashboard.html`

### Exit criteria

Admins can perform authorized management tasks; sellers can access only their own marketplace data; unauthorized roles are rejected by the server.

**Implementation note:** Admin catalog/user/listing/order operations, dashboard counts, audit events, and seller fulfillment controls are implemented. Review moderation and sales reporting remain Phase 10 P1 work. Runtime access requires configured MongoDB and provisioned admin/seller accounts.

---

## Phase 9 — Core MVP integration and acceptance

**Purpose:** Verify that the essential system works as a single product.

### End-to-end scenario

1. Admin adds a new retail book.
2. Buyer registers, logs in, browses, and purchases the book with COD.
3. A seller activates seller capabilities and creates a secondhand listing.
4. Admin approves the listing.
5. Another buyer purchases the used listing.
6. Buyers and admin view the appropriate orders and statuses.

### Work items

- Integrate frontend, API, database, image storage, and permissions.
- Verify acceptance criteria for P0 stories and the PRD’s core functional test cases.
- Check mobile/tablet/desktop layouts, keyboard navigation, labels, focus visibility, and contrast.
- Verify loading, empty, validation, and API-failure states.
- Complete API documentation and Postman collection for implemented endpoints.

### Exit criteria

The end-to-end scenario works with persistent data, all P0 acceptance criteria pass, and there are no unresolved critical defects.

---

## Phase 10 — P1 features

**Purpose:** Expand the stable MVP with the PRD’s next-priority capabilities.

### Work items

- [x] Stripe Test Mode checkout, verified webhooks, payment failure/cancellation handling, and idempotent event processing.
- [x] Wishlist for new and secondhand items.
- [x] Verified-purchase reviews and ratings with moderation.
- [x] Digital library and authorized downloads for eligible digital purchases.
- [x] Seller statistics and admin sales reports.

### Exit criteria

Feature code, interfaces, and documentation are implemented. Runtime and acceptance verification remain pending MongoDB setup and Stripe test credentials.

---

## Phase 11 — Hardening, deployment, and final documentation

**Purpose:** Prepare the application for a reliable demonstration or release.

### Work items

- [x] Document local/production environment variables, replica-set requirement, backups, logs, and monitoring operations.
- [x] Review authentication, permissions, upload validation, payment webhooks, rate limits, and digital-file access in code.
- [x] Document supported runtime and responsive/browser acceptance checklist.
- [x] Finish README, API documentation, database documentation/ERD, Postman collection, and demo instructions.

### Exit criteria

Implementation and documentation are complete. Deployment configuration and demonstration acceptance remain pending a concrete runtime environment and database-backed walkthrough.

---

## Dependencies and parallel work

- Complete Phases 0–2 before independent feature implementation so the team shares decisions, schemas, and API contracts.
- Frontend and backend work can proceed in parallel after the contracts are agreed. The frontend may use mock responses until endpoints are ready.
- Marketplace checkout depends on listing moderation, condition rules, and inventory behavior.
- Admin moderation depends on listing status and ownership rules.
- Stripe depends on stable order and inventory behavior from the COD workflow.

## Definition of Done

A feature is complete when its user interface, API, database behavior, validation, authorization, loading/error states, documentation, and acceptance checks are integrated and reviewed. A page that only uses hard-coded sample data is not considered a completed feature unless it is explicitly marked as a prototype.

## Future scope

Keep these PRD items outside the initial implementation unless the team reprioritizes them: AI recommendations, real-time seller messaging, auctions, coupons/discounts, automated seller payouts, live courier tracking, multi-language support, and native mobile applications.
