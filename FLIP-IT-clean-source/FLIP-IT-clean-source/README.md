# FLIP IT — Marketplace Website

A locally runnable e-commerce system for a curated pre-owned and refurbished goods business. The project includes a customer storefront and a separate, role-protected administrator workspace. There is no seller portal.

**Project status:** working local implementation with seeded demonstration records. FLIP IT's separate feasibility study was not included with the supplied materials, so business-specific values and policies that are not stated in the development directive are identified as provisional and must be confirmed before a real launch.

## 1. Technology choices

| Layer | Choice | Reason |
|---|---|---|
| Frontend | HTML5, CSS, vanilla JavaScript | Fast, responsive, and easy to edit while learning |
| Runtime / backend | Node.js 22.13+ | One runtime for the website and API |
| HTTP server | Native `node:http` | No extra server framework or paid service |
| Database | SQLite through `node:sqlite` | Persistent relational data in a local file |
| Authentication | Server-side sessions in SQLite | Session tokens are not stored in browser local storage |
| Password storage | Node `scrypt` | Passwords are not stored as readable text |
| Uploads | Local file storage | Product photos remain on the local machine |

There are no third-party npm runtime dependencies. The project uses the built-in `node:sqlite` API, which may display an experimental-feature warning on some Node 22 releases. The warning does not prevent the application from starting.

## 2. Requirements

- Node.js **22.13.0 or later**. Node 22.16.0 was used for development and testing.
- A modern browser (Chrome, Edge, Firefox, or Safari).
- Windows, macOS, or Linux.

No MySQL server, PHP installation, React setup, cloud database, or payment-gateway account is required.

## 3. Run the website

### Windows PowerShell

1. Extract the project ZIP.
2. Open PowerShell in the extracted `flip-it` folder.
3. Create the local environment file:

```powershell
Copy-Item .env.example .env
```

4. Open `.env` and change the local administrator password before using the site:

```powershell
notepad .env
```

5. Start the website:

```powershell
npm start
```

### macOS / Linux

```bash
cp .env.example .env
# Edit .env and change ADMIN_PASSWORD before first startup.
npm start
```

The first startup automatically creates the SQLite database, base categories, provisional condition grades, fulfillment methods, a manual payment option, one local administrator account, and sample product records.

Open these addresses in your browser:

- **Customer storefront:** http://127.0.0.1:3000/
- **Administrator sign-in and console:** http://127.0.0.1:3000/admin

To stop the server, return to the terminal and press **Ctrl + C**.

### Local administrator account

The default values in `.env.example` are only for local development:

| Field | Default |
|---|---|
| Email | `admin@flipit.local` |
| Password | `FlipItAdmin!2026` |

Change `ADMIN_EMAIL`, `ADMIN_NAME`, and especially `ADMIN_PASSWORD` in `.env` **before the first startup**. The administrator is created when the database is first initialized. Changing `.env` after that does not automatically overwrite the existing account password. Do not expose the default credentials to the public internet.

## 4. Run the automated tests

Open a second terminal in the `flip-it` project folder and run:

```bash
npm test
```

The Node test runner starts an isolated server and temporary database, exercises customer/admin access and the order/payment/return workflow, then removes its temporary test database. It does not use or overwrite your working `data/flipit.sqlite` file.

The automated checks include:

- Health endpoint, storefront shell, CSS delivery, and security response headers.
- Registration, duplicate email rejection, login, logout, and role-based access.
- Product reservation and protection against ordering the same one-off item twice.
- Rejection of fulfillment before payment verification.
- Explicitly simulated payment submission and administrator verification.
- Per-item return selection, inspection gate, re-grading, relisting, and preservation of other sold items.
- Product creation, including draft inventory behavior.
- Custom category creation, editing, safe deletion, and protection for categories referenced by products.
- Activity-log deletion with an auditable deletion event.
- Admin reports.

## 5. Main customer features

- Homepage with the FLIP IT brand, category discovery, featured products, and a short explanation of the inspection/refurbishment process.
- Search, category and condition filters, and price/name/date sorting.
- Individual product pages with SKU, price, condition grade, description, and inspection/refurbishment notes.
- Shopping bag with item removal and checkout.
- Customer account registration and sign-in.
- Contact details and default address management.
- Order history and individual order details.
- Payment reference submission for administrator review.
- Order and fulfillment status visibility.
- Return requests for selected items within an eligible order, plus return status visibility.

## 6. Main administrator features

- Separate administrator sign-in and protected API routes.
- Dashboard with product, inventory, order, customer, payment-review, return, and recorded-sales indicators.
- Product creation, editing, archiving, photo upload, SKU, price, grade, category, and availability management.
- Product inventory reservation and restocking checks.
- Category creation and editing; unused custom categories can be permanently removed, while categories linked to products must be deactivated to preserve inventory history. Built-in categories can be deactivated but not permanently removed.
- Individual activity-log deletion with a separate audit entry recording that a log was removed.
- Order review, manual payment verification/rejection, delivery-fee confirmation, order status updates, courier/tracking notes, and pickup instructions.
- Return review, approval/rejection, received/inspection status, re-grading, sellable/unsellable disposition, and refund-record creation.
- Customer record viewing.
- Store information, accepted payment methods, and fulfillment option settings.
- Sales/inventory reports and a system activity log.

## 7. Important operating behavior

### One-off inventory

Every product has a unique SKU and a stock quantity constrained to `0` or `1`. When an order is placed, available items are reserved in a database transaction. That prevents a second customer from ordering the same piece while the order is being reviewed. When payment is verified, reserved items are marked sold and the order is confirmed. Cancelling an unpaid reserved order releases its products.

### Payment handling

The initial project does **not** connect to GCash, Maya, a bank API, PayPal, Stripe, or another external gateway. A customer can submit a payment reference/note; the administrator reviews and verifies or rejects it. The website never claims that it transferred money. The initial payment option is a placeholder and must be renamed and configured with verified business instructions before real customers use it.

### Delivery and pickup

The initial records include store pickup, delivery, and furniture delivery. The delivery and furniture-delivery fee fields start unconfigured, so those orders remain awaiting a quote until an administrator enters the confirmed fee. The default store-pickup fee is seeded as zero as a development assumption; confirm the actual pickup fee and store address before launch. Administrators can record courier, tracking, scheduled-date, and pickup-instruction information.

### Returns and refunds

The customer selects the particular item(s) in an order that they are requesting to return. The admin workflow is request review → approved → received/under inspection → sellable or not sellable. A sellable product is regraded and relisted; an unsellable product is marked unavailable with zero quantity. Partial returns do not accidentally relist other items in the same order. Refund records are administrative records only; the website does not transfer or return money.

The current implementation permits a request only once an order is marked delivered or completed. The actual return window, eligibility rules, exclusions, and refund policy must be checked against the official FLIP IT feasibility study or business policy before launch.

## 8. Configuration before a real demonstration or launch

Sign into the admin area and review **Store settings**. At minimum:

1. Set the actual store name, contact email, address, and About copy.
2. Replace the placeholder manual payment method with the approved method(s) and verified payment instructions. Add any additional accepted options only after confirming the destination details.
3. Configure delivery and furniture-delivery fees and service descriptions. The website supports a per-order quote where the fee is unknown at checkout.
4. Confirm the store-pickup fee, location, and pickup instructions.
5. Replace the sample condition-grade labels and descriptions with the official grading criteria.
6. Replace the sample catalog, images, prices, and refurbishment notes with actual products that have been inspected.
7. Confirm return eligibility, time limits, refund handling, and delivery procedures.

The seeded product photos are demonstration imagery, not photographs of actual FLIP IT stock. Replace them with photos the business owns or has permission to use. If the browser cannot reach the remote demo-image host, a local neutral fallback image is shown.

## 9. Database and project structure

The database is created automatically at `data/flipit.sqlite` the first time the server starts. It is not committed to the project ZIP; every fresh extraction creates a clean database and seed records on startup.

Uploaded product photos are stored under `storage/uploads/` with generated filenames. The upload endpoint accepts JPEG, PNG, and WebP images up to 5 MB and checks the file signature before saving.

```text
flip-it/
├── database/
│   └── schema.sql             # Normalized SQLite schema
├── docs/
│   └── IMPLEMENTATION.md      # Architecture and workflow notes
├── public/
│   ├── assets/
│   │   ├── flipit-mark.png    # Cropped transparent brand mark
│   │   └── product-fallback.svg
│   ├── app.js                 # Customer and admin screens / interactions
│   ├── index.html             # Application shell
│   └── styles.css             # Responsive visual system
├── src/
│   ├── db.js                  # SQLite setup, seed records, activity log
│   ├── security.js            # Session, password, CSRF, cookie helpers
│   └── server.js              # HTTP server, APIs, validation, workflows
├── storage/
│   └── uploads/               # Uploaded product photos
├── tests/
│   └── smoke.test.js          # Automated integration test
├── .env.example               # Local configuration template
├── .gitignore
├── package.json
└── README.md
```

### Important database tables

`users`, `sessions`, `categories`, `condition_grades`, `products`, `product_images`, `fulfillment_methods`, `payment_methods`, `orders`, `order_items`, `payments`, `deliveries`, `return_requests`, `return_request_items`, `refunds`, `store_settings`, and `activity_logs`.

The full creation script is in `database/schema.sql`. The `src/db.js` file applies it and inserts the development seed data.

## 10. Environment variables

| Variable | Purpose | Default |
|---|---|---|
| `HOST` | Local bind address | `127.0.0.1` |
| `PORT` | HTTP port | `3000` |
| `NODE_ENV` | Enables production cookie settings when `production` | `development` |
| `SESSION_DAYS` | Session lifetime | `7` |
| `ADMIN_NAME` | Initial admin display name | `FLIP IT Administrator` |
| `ADMIN_EMAIL` | Initial admin email | `admin@flipit.local` |
| `ADMIN_PASSWORD` | Initial admin password | `FlipItAdmin!2026` |
| `STORE_NAME` | Initial store display name | `FLIP IT` |
| `DB_PATH` | Optional custom SQLite path | `data/flipit.sqlite` |

The server binds to localhost by default. This is intentional for a local school-project demo; it is not a production hosting configuration. Before public deployment, arrange HTTPS, production secrets, backups, operational monitoring, privacy/retention policy, and a security review.

## 11. Design reference used

The visual and interaction review draws on the design guidance you supplied:

- [Impeccable](https://github.com/pbakaus/impeccable) — critique, audit, and avoid generic design defaults.
- [UI UX Pro Max](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) — establish a consistent visual system and component patterns.
- [Taste Skill](https://github.com/Leonxlnx/taste-skill) — treat layout, copy, and visual quality as one design task.
- [Modern Web Guidance](https://github.com/GoogleChrome/modern-web-guidance) — use current browser platform patterns and responsive/accessibility considerations.
- [Unslop](https://github.com/heydamir/unslop) — review for generic AI-template styling and remove unnecessary visual effects.

These links informed the design approach; the repositories are not runtime dependencies of this website.
