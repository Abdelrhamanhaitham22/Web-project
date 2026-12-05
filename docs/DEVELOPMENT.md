# Local Development Notes

## Environment and server

Copy backend/.env.example to backend/.env, then set `JWT_SECRET` to a random value of at least 32 characters (for example, generate one with `node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"`). Configure MongoDB as described below. The example file is safe to commit; backend/.env is ignored. Do not commit real credentials.

Install packages with npm --prefix backend install and start the development server with npm --prefix backend run dev. By default Express serves frontend/ and the API from the same origin at port 5000. The browser API helper uses the relative /api/v1 base path. The health route is GET /api/v1/health and reports whether MongoDB is connected.

For a separately served frontend, set FRONTEND_ORIGIN to the exact browser origin and change the data-api-base-url attribute in frontend/index.html to the backend API origin, ending in /api/v1. Do not use wildcard CORS with cookies.

## MongoDB

Configure MONGODB_URI for a local MongoDB or development Atlas database. The checkout design requires multi-document transactions, so the database used for checkout development must support transactions (a replica set or suitable Atlas deployment). A standalone local MongoDB process is not sufficient for those later checkout flows.

The server waits for MongoDB to connect before listening. This prevents the app from accepting database-backed requests while the database is unavailable. Readiness is exposed at /api/v1/health.

Marketplace image uploads accept JPG, PNG, or WebP files up to 5 MB each (up to six per upload request). During local development Express serves them from `frontend/uploads/listings/`; uploaded files are ignored by Git. This filesystem storage is for local use. Configure durable object storage before deploying multiple app instances or ephemeral containers.

COD shipping cost is configured with `SHIPPING_COST_MINOR` in integer piastres. It defaults to zero until the team confirms a fee. Checkout spans multiple MongoDB documents and requires a replica-set deployment (including a single-node local replica set); a standalone MongoDB server cannot complete checkout transactions.

For local transaction support, configure MongoDB as a single-node replica set and use a URI with `replicaSet=rs0` (for example, `mongodb://127.0.0.1:27017/dual_market_bookstore?replicaSet=rs0`). Initialize the replica set once with `rs.initiate()` in `mongosh`; wait for the member to become PRIMARY before starting checkout. The API creates collections/indexes through Mongoose as data is written. Back up with `mongodump` before upgrades or demo resets; restore into a separate database first and verify before replacing active data.

In this workspace, MongoDB Community is unpacked under the ignored `.local/mongodb/` directory and its data lives in `.local/mongodb-data/`. To restart it after Windows restarts, open PowerShell at the repository root and run:

```powershell
$mongoRoot = (Get-Location).Path
$mongoBin = Join-Path $mongoRoot '.local/mongodb/mongodb-win32-x86_64-windows-9.0.8/bin/mongod.exe'
$mongoDb = Join-Path $mongoRoot '.local/mongodb-data'
Start-Process -FilePath $mongoBin -ArgumentList ('--dbpath "' + $mongoDb + '" --replSet rs0 --bind_ip 127.0.0.1 --port 27017') -WindowStyle Hidden
npm --prefix backend run dev
```

Stripe is optional. For local online-checkout testing, use a Stripe test secret beginning `sk_test_` and its webhook signing secret. Production can use a Stripe live secret beginning `sk_live_` with the matching live webhook signing secret. Point the webhook at `/api/v1/payments/stripe/webhook`. Digital books require online payment; physical books can use cash on delivery or online payment. The reservation worker releases expired inventory every minute. Never use live keys in local development, and configure HTTPS, durable private file storage, a managed replica set, secret management, and tested backups before production.

## Seed data and administrator bootstrap

The Phase 5 catalog adds a deterministic sample catalog. For local MongoDB only, run `$env:CATALOG_SEED_CONFIRM='YES'; npm --prefix backend run seed-catalog`. The script refuses production mode and non-local databases unless `ALLOW_REMOTE_CATALOG_SEED=YES` is also set. It upserts sample categories/books by stable slugs and ISBNs; seeded records can be edited or deactivated through the admin catalog API. Review the target `MONGODB_URI` before running it.

Do not create an admin through public registration. For a local development admin, set `ADMIN_BOOTSTRAP_EMAIL` and a 12+ character `ADMIN_BOOTSTRAP_PASSWORD` in backend/.env, run `npm --prefix backend run bootstrap-admin`, then remove those credentials. This command refuses production execution and refuses to overwrite an existing email. It never prints the password or hash. Production admin provisioning remains an operational task requiring a separately reviewed process.

