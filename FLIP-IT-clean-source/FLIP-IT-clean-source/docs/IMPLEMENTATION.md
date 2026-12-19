# FLIP IT — Implementation notes

## Architecture overview

```text
Browser
  ├── public/index.html
  ├── public/styles.css
  └── public/app.js
         │ same-origin JSON requests
         ▼
Node.js HTTP server (src/server.js)
  ├── Authentication + authorization
  ├── CSRF and same-origin checks
  ├── Input validation and file signature checks
  ├── Customer product/order/payment/return APIs
  └── Admin product/inventory/order/return/report APIs
         │ prepared SQL statements
         ▼
SQLite database (data/flipit.sqlite)
  ├── Customer and administrator accounts
  ├── Product catalog and inventory
  ├── Orders, order items, payments, fulfillment
  ├── Return requests, returned order items, refunds
  └── Store settings and activity log
```

The browser application is a dependency-free single-page interface. Direct URLs and browser history are supported by the server returning the application shell for non-file routes. All customer and administrator data operations are performed by server-side API handlers.

## Security controls implemented

- Passwords are salted and hashed with `scrypt`; raw passwords are never inserted into the database.
- Session tokens are generated randomly; only SHA-256 token hashes are stored in SQLite.
- Session cookies are `HttpOnly`, `SameSite=Lax`, and receive the `Secure` attribute in production mode.
- Write operations for signed-in users require a matching session CSRF token and same-origin validation.
- Admin APIs require the administrator role; customer routes require the customer role.
- Login attempts are temporarily limited by IP and email key.
- SQL queries use prepared statements for user-supplied values.
- Dynamic text is HTML-escaped before insertion into the application UI.
- Uploads are limited to JPEG/PNG/WebP, capped at 5 MB, checked against their file signatures, and saved using random server-generated filenames.
- Response headers include `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, a restrictive Content Security Policy, Referrer Policy, and a Permissions Policy.
- Static file path handling checks normalized relative paths to prevent directory traversal.

This is a local project implementation, not a substitute for a formal production penetration test or privacy/security review.

## Inventory lifecycle

```text
available (quantity 1)
       │ customer places an order
       ▼
reserved (quantity 0)
       │ payment reviewed and verified
       ▼
sold (quantity 0)
       │
       ├── return received + inspection + sellable → available (quantity 1, regraded)
       └── return received + inspection + not sellable → unavailable (quantity 0)
```

A database transaction reserves the product when the order is placed. The unique product record and conditional stock update prevent simultaneous orders from claiming the same product. Unpaid order cancellation releases only the products still reserved by that order. Reopening sold stock through product editing requires an explicit re-inspection confirmation.

## Order lifecycle

- `awaiting_quote`: an order uses a fulfillment method with an unset fee.
- `pending_payment`: total is known; the customer may submit payment details.
- `payment_review`: a payment reference has been submitted and awaits admin review.
- `confirmed`: admin verified the payment; reserved items are marked sold.
- `processing`, `ready_for_pickup`, `out_for_delivery`, `delivered`, `completed`: fulfillment updates recorded by admin.
- `cancelled`: an unpaid reservation is released; an already sold item is not silently restocked.
- `return_requested`, `returned`, `refunded`: customer return and admin refund-record states.

The administrator can confirm an order only after a verified payment record exists. A delivery quote must be entered before an `awaiting_quote` order can move into `pending_payment`.

## Returns

`return_request_items` maps each request to the selected product IDs. The return screen never automatically assumes every item in the order is returned. An admin must mark the request as received/under inspection before a sellable or unsellable disposition can change product inventory. When a partial return is processed, the order returns to its previous fulfillment status if other sold products remain in the order. A refund record describes a manual administrative record; the code does not issue a transfer.

## Known configuration dependencies / exclusions

- The feasibility study was not present in the supplied material. Grading names, acceptance criteria, return rules, fee amounts, store pickup address, and approved payment methods need confirmation.
- The default grade labels and products are demo data.
- Demo product images are remote Unsplash URLs; upload authentic product photos before presenting the inventory as real.
- Payment is simulated as a reference submission plus administrator verification; no external gateway is integrated.
- Delivery and furniture-delivery charges default to unconfigured quotes. The store pickup fee defaults to zero for local development and must be confirmed.
- Refunds are recorded in the database only; they are not paid out by the app.
- There is no seller role, seller dashboard, or seller registration.
- The app is intended to run on localhost for the current project phase. Public deployment, HTTPS termination, database backup strategy, account recovery, and formal operational policies require separate setup.

## Administrator maintenance actions

The overview shortcut opens the product editor directly. Category management supports editing and removing unused custom categories; built-in categories and categories referenced by products cannot be permanently deleted. The activity log supports individual deletion and writes a separate audit entry for each deletion.
