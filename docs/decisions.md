# Project Decision Log

This log captures the Phase 0 baseline for the Dual-Market Online Bookstore. Decisions are classified as **Specified** when the PRD states them as requirements, and **Proposed baseline** when the PRD presents them as assumptions or asks the team to confirm them. Proposed baselines are used to plan the build, but the team should ratify them before the affected feature is implemented.

## Project baseline

| Area | Phase 0 baseline | Status / source |
|---|---|---|
| Frontend | Multi-page HTML5, CSS3, vanilla JavaScript ES6+, no frontend framework | Specified in PRD §§2.1, 3 |
| API communication | Native Fetch API through a centralized frontend API module | Specified in PRD §§2.1, 15 |
| Backend | Node.js and Express.js REST API | Specified in PRD §§2.1, 5 |
| Database | MongoDB with Mongoose | Specified in PRD §§2.1, 5, 11 |
| Authentication | JWT in HttpOnly cookies; CSRF protection; secure production cookie settings | Proposed baseline in PRD §29; ratify before auth implementation |
| Currency | EGP, configurable | Proposed baseline in PRD §29 |
| Initial release | Core marketplace flow: accounts/roles, retail catalog, categories, secondhand listings and grading, images, search/filtering, unified cart, COD checkout, orders, and admin management | Specified as Phase 1 Core MVP in PRD §25 |
| P1 scope | Stripe Test Mode, reviews, wishlist, digital books, seller statistics, and sales reports after the core MVP | Proposed prioritization across PRD §§18, 25, 29 |
| Digital books | Defer from the core MVP; if included in P1, new retail digital titles only and online payment required | Proposed baseline in PRD §§18, 25, 29 |
| Condition grading | Score = 0.25×cover + 0.35×pages + 0.25×binding + 0.15×absence-of-markings; each input 0–100. Grades: 85–100 Like New, 65–84.99 Good, 40–64.99 Fair, below 40 Unacceptable. Missing pages or severe damage is Unacceptable. Backend score is authoritative. | Specified in PRD §7.4 and related test cases |
| Used listing quantity | One physical copy per listing; prevent duplicate purchase | Specified in PRD §§2.2, 8, 19 |
| Seller capability | Buyer account can activate seller functionality; no separate seller account | Proposed baseline in PRD §29 |
| Listing visibility | Admin approval is required before public display | Proposed baseline in PRD §29; supported by marketplace requirements |
| Shipping | Administrator-coordinated fulfillment; configurable shipping cost. Calculate totals on the server. EGP 50 examples in wireframes are illustrative, not a fixed fee. | Proposed baseline in PRD §§8, 29; exact fee/rules remain open |
| Taxes, discounts, commissions | Excluded from initial MVP | Specified/proposed in PRD §§8, 29 |
| Repository | Start with the PRD's clean `frontend/`, `backend/`, `docs/`, and `postman/` structure. Existing React app is not the implementation base. Preserve it until a clean rebuild/migration plan is agreed in Phase 1. | Based on user's instruction to start from zero and PRD §23 |
| Team ownership | Person 1: frontend; Person 2: auth/users/security; Person 3: business APIs; Person 4: user/books data; Person 5: marketplace/orders data. Names are not provided. | Specified role allocation in PRD §§20–21; assign actual names before parallel work |
| Timeline | Use phase exit criteria to plan. Six weeks is a PRD estimate, not a committed deadline. | Proposed estimate in PRD §29 |

## Items to ratify before implementation

- [ ] Team accepts the proposed authentication and CSRF approach.
- [ ] Team accepts the P0/P1 boundary above, especially deferring digital books and payment beyond COD from the core MVP.
- [ ] Team confirms shipping eligibility and the configurable fee rule; the numeric fee may be set as configuration later.
- [ ] Team confirms the five role owners and fills in their names.
- [ ] Team agrees to keep the existing React files untouched until Phase 1 establishes the clean repository/rebuild approach.

## Phase 0 outcome

The PRD decisions and working defaults are now recorded. The implementation plan can proceed from this baseline. The ratification items above are the only remaining Phase 0 team inputs; no team approval is implied by recording a proposed baseline.
