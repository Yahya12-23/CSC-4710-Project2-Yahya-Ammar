# CSC 4710 Project 2

Flooring Projects is a Node.js and MySQL website for managing flooring sales and installation. Clients submit room measurements and photos, review quotes, and accept a quote to schedule an order. Anna manages the product catalog, estimates jobs, and runs reports.

## Run locally

Use Node.js 22 or newer and MySQL 8.x. XAMPP's MariaDB also supports the schema. On macOS with XAMPP, open Manager, choose **Manage Servers**, and start **MySQL Database**. Run the setup commands from the project directory.

```sh
npm ci
mysql -h 127.0.0.1 -u root -p < db/schema.sql
[ -f .env ] || cp .env.example .env
```

With XAMPP on macOS, use `/Applications/XAMPP/xamppfiles/bin/mysql` in place of `mysql` if the command is unavailable. Set `DB_USER` and `DB_PASSWORD` in `.env` to match your database login. For a local XAMPP installation with a blank root password, press Return at the MySQL prompt and leave `DB_PASSWORD` empty. If MySQL uses a different port, change `DB_PORT` and use the same port in the setup command. For a Unix socket connection, use `mysql --socket=/Applications/XAMPP/xamppfiles/var/mysql/mysql.sock -u root -p < db/schema.sql` and set `DB_SOCKET` in `.env` to that path.

```sh
npm run db:seed
npm start
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000). The seed script populates a synthetic catalog, client accounts, pending requests, accepted orders, and completed paid jobs. You can also register new clients in the app. Registration uses a choice of test cards for the classroom demo.

| Demo login | Role | Password |
| --- | --- | --- |
| `anna@flooring.test` | Anna | `FlooringDemo2026!` |
| `morgan@flooring.test` | Client with orders and a pending request | `FlooringDemo2026!` |
| `riley@flooring.test` | Client with three pending requests | `FlooringDemo2026!` |
| `sam@flooring.test` | Registered client with no requests | `FlooringDemo2026!` |

## Try the quote workflow

1. Sign in as Morgan and submit a new request. Add another room, select products for both rooms, and optionally attach photos.
2. Sign in as Anna. Open the request, choose a product and waste percentage for each room, enter labor and any other charges, and send the quote.
3. Sign in as Morgan and send a counterproposal. As Anna, send a revised quote.
4. As Morgan, accept the revised quote and open the order. The request page keeps both quote versions and the counterproposal.

Anna's **Reports** page runs all ten queries directly from `sql.txt`. Select a month in **This Month's Flooring Sales**. Accepting another quote during that month adds a sale. If Riley accepts a quote, Riley leaves **Window Shoppers**. If Sam submits a first request, Sam leaves **Registered but Inactive Clients**.

## Project split

We split the work 50/50. We worked together for about 15 hours total. About 10 hours at week 1 12/06-12/12 and went to planning and coding, and about 5 hours 12/13-12/14 went to recording and gathering the final submission materials.

| Partner | Work |
| --- | --- |
| Yahya Alhawati | Client accounts, flooring catalog, requests and photos, quote history and negotiation, order creation, and reports 1–5 |
| Ammar Deno | Installation progress and completion, billing and revisions, disputes, test-card payments, and reports 6–10 |

The order details page reads `orders` and `order_material_usage`. Record installed square feet and actual material quantity per accepted quote room. Actual quantity uses the unit saved on `quote_materials`. Each accepted quote keeps its own product name, unit price, coverage, waste, and estimate. Report 5 uses the agreed price from that quote.

Billing tables are in `db/schema.sql`. Each order can have one bill with consecutive versions and a history of events. `bills.created_at` records when the original bill was issued. Save the version ID with each payment and use `payments.paid_at` for payment timing. Revisions keep the original bill date for overdue and payment-time reports.

## Try installation and billing

1. Sign in as Anna and open **Basement vinyl** from **Orders**. Start the installation and record its completion with the actual material used and the installed square footage.
2. Issue a bill from the order. Sign in as Jordan and dispute it. Sign in as Anna to reply, then issue a revised bill with a credit reflected in the amount. Sign in as Jordan to pay the current version with the registered test card.
3. In a fresh demo database, the **Problem Customers** report includes Drew and Taylor. Sign in as `drew@flooring.test` with the demo password and pay **Pantry tile** within seven days after it became overdue. Drew leaves the report and Taylor stays. Run this demo soon after seeding because the bill dates age with the database clock.

## Database files

- [`db/schema.sql`](db/schema.sql) creates the database and its 15 tables.
- [`scripts/seed.js`](scripts/seed.js) adds demo accounts and sample records through `npm run db:seed`.
- [`sql.txt`](sql.txt) contains the ten numbered dashboard queries.

The expanded sample data is installed by the seed script on a new database. An existing database keeps its existing sample records.
