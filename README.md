# Ledger & Co. Business Back Office

A full-stack business workspace for Kenyan small businesses. The React frontend uses a Node.js/Express API and PostgreSQL for authentication and persistent customer, inventory, invoice, payment, expense, reporting, settings, and membership data. Monetary values use KES, and the workspace clock uses its configured IANA timezone (Africa/Nairobi by default).

## Requirements

- Node.js 20.19+ or 22.12+
- PostgreSQL 14+
- npm

## Project structure

```text
server/
  app.js                 Express middleware and route composition
  routes/                Auth, customers, products, invoices, expenses, reports, settings, users, integrations
  middleware/            Session, CSRF, authorization, and audit helpers
  lib/                   Validation schemas, money helpers, and database errors
  db.js config.js         PostgreSQL pool and validated runtime configuration
  schema.sql migrate.js   Database schema and migration runner
src/
  App.jsx                Application bootstrap and identity state
  components/            Shared forms, tables, dialogs, icons, and content blocks
  features/              Auth, workspace, dashboard, invoices, reports, settings, users, integrations
  hooks/ lib/             Shared clock hook, API client, and display formatting
```

Feature endpoints are registered in focused route modules. Shared database and session middleware live outside those modules, and the React shell delegates page behavior to feature screens.

## Local setup

1. Install dependencies with `npm install`.
2. Create a PostgreSQL database and copy `.env.example` to `.env`.
3. Set `DATABASE_URL` and a private `SESSION_SECRET` of at least 32 characters. Keep `.env` out of source control.
4. Apply the schema with `npm run db:migrate`.
5. Start the API and Vite frontend with `npm run dev`, then open the Vite URL shown in the terminal.
6. Create the first owner account using the sign-up screen.

The API requires a working PostgreSQL connection. It does not create sample data or simulate successful authentication when the database is unavailable.

## Available workflows

- Secure email/password sign-up and sign-in with database-backed sessions and CSRF protection.
- Tenant-scoped customer and product records, stock adjustments, invoice issue/cancellation, payment recording, and expense tracking.
- Invoice balances account for completed partial payments. Issuing an invoice deducts tracked stock; cancellation restores it only if no payment is pending or completed.
- Live dashboard and reports, configurable business details, role-based member access, audit records, and a dynamic workspace date/time.
- Optional SMTP invoice delivery and Safaricom Daraja STK-push support, when configured with valid credentials and a public HTTPS callback endpoint.

## Optional integrations

SMTP and M-Pesa are disabled until deployment credentials are supplied. M-Pesa requests and callbacks require authorized Daraja credentials and sandbox testing before production use. KRA eTIMS is shown as requiring official onboarding; this project does not claim to implement the KRA API. Do not add provider secrets to source code or commit them.

## Production

Set `NODE_ENV=production`, `APP_ORIGIN`, secure database connection settings, and a strong `SESSION_SECRET`. Configure HTTPS at the deployment edge and set `SESSION_COOKIE_SECURE=true`. Build the frontend with `npm run build`; `npm start` serves the API and built frontend from the same origin. Run `npm run db:migrate` as a deployment step before starting the service.

## Validation

```sh
npm test
npm run lint
npm run build
```
