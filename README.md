# Thulasi Billing – Fullstack ERP, Billing & Wholesale Ledger System

**Thulasi Billing** (`thulasi-billing`) is a fullstack fireworks / wholesale & retail billing, inventory, despatch, accounting, and customer ledger application built with **React 19 + TypeScript + Vite + Material UI** on the frontend and **Node.js + Express + TypeScript + MongoDB (Mongoose)** on the backend.

- **Production Domain**: `https://thulasibilling.gemshine.tech`
- **Backend Port**: `5037` (local dev default fallback: `5017`)
- **Database**: MongoDB (`thulasi_crackers`)

---

## Key Modules & Capabilities

### 1. Master Management (`Master`)
- **Wholesale Customers (`Wholesale Customers`)**: Dedicated wholesale customer master (`WC-xxxx`) with Customer Name, Company Name, 10-digit Mobile validation, Billing Address, 15-character uppercase GSTIN validation, City, State, and Opening Balance (Debit / Credit + Date). Every field is optional with validation applied when populated.
- **Retail Customers (`Customers (Retail)`)**: Independent retail customer directory (`#xxxx`) with quick bill history and estimate shortcuts.
- **Product Master (`Product`)**:
  - **Price Map Master (`pricemap master`)**: Shop/list-wise price maps (e.g., `Thulasi`, `MSK`, `Manjula`, `Gift`, `MPS`, or custom maps).
  - **Retail Sales Catalog (`product-Retail sales`)**: Product CRUD, serial numbers, categories, units, stock quantities, MRP/rates, Excel bulk import, and print catalog.
  - **Product Price Map (`product-price map`)**: Dual-rate mapping per product & shop with separate **Estimate Rate** (used automatically in Estimate bills) and **Wholesale Rate** (used automatically in Wholesale bills).

### 2. Sales & Billing (`Sales`)
- **Sales Invoice / Tax Bill (`GST Bill`)**: Full GST billing (`CGST + SGST` or `IGST`), HSN codes, reverse charge, vehicle & e-way bill details, Indian number-to-words conversion, multi-session draft tabs, duplicate-to-customers, PDF download, and multi-copy print (`Original / Duplicate / Triplicate`).
- **Estimate (`Estimate`)**: Multi-session retail billing with rapid code/quantity entry, Price Map rate switching, discounts (`%` or `₹`), packing charges, stock deduction, automatic post-save reset to a fresh bill, and direct print/WhatsApp PDF share.
- **Wholesale Billing (`Wholesale`)**:
  - Integrated exclusively with **Wholesale Customers Master** (searchable by customer name, company name, or mobile).
  - Auto-populates customer details (Name, Company, Mobile, GSTIN, Billing Address, State) and shows **Current Outstanding Balance** live.
  - Supports **+ Add Customer** directly from the billing screen.
  - Auto-numbers bills (`WH-001`, `WH-002`, ...) and automatically posts a **Debit** entry to the customer's wholesale ledger (`CustomerTransaction`), recalculating running balances atomically.
  - **Retail Billing remains 100% independent** of Wholesale Customer Master & Wholesale Ledger.

### 3. Purchase & Stock Inward (`Purchase Entry`)
- Supplier purchase entry (`Godown` / `Shop` stock destinations), invoice tracking, automatic stock updates (`Inventory` + `Product`), details view, edit/delete, and PDF export.

### 4. Accounting & Transactions (`Transaction`)
- **Cash Entry (`Cash Entry`)**: Cash/UPI/Bank Receipt & Payment vouchers (`CE-xxxx`).
- **Journal Entry (`Journal Entry`)**: Double-entry Debit/Credit journal vouchers (`JE-xxxx`).
- **Customer Payments (`Wholesale Payments`)**: Receive wholesale customer payments (`PAY-xxx`) via `Cash`, `Bank Transfer`, `UPI`, `Cheque`, or `Other`, showing live **Previous → New Outstanding Balance**, automatically posting a **Credit** transaction to the wholesale ledger, with full Edit/Delete ledger recalculation.

### 5. Logistics (`Despatch`)
- Bill-linked and manual despatch register (`LR No`, `LR Date`, `Transport`, `Bundles/Cases`, `Agent`), sync from bills, sorting, print, and export.

### 6. Reports & Wholesale Ledger (`Reports`)
- **Day Book (`Day Book`)**: Consolidated daily ledger across Sales Invoices, Wholesale Bills, Purchases, Cash Receipts/Payments, Wholesale Customer Payments, and Journal Entries with preset/custom date ranges, CSV export, and print.
- **Sales Bill Register (`Reports`)**: Searchable/sortable bill register with line-item inspection, edit, duplicate-to-customers, PDF/transport receipt upload (Cloudinary/DB), date-range print, and CSV export.
- **Customer Ledger (`Wholesale Ledger`)**: Dedicated wholesale customer statement (`Date | Reference No | Description | Debit | Credit | Balance`), KPI summary cards, date filters (`All`, `Today`, `This Week`, `This Month`, `Custom Range`), **View Bill Reference** modal, **Print Ledger**, **Download PDF**, and **Export Excel**.
- **Wholesale Outstanding (`Wholesale Outstanding`)**: Executive summary cards (Total Customers, Total Outstanding, Payments Received, Pending, Zero Balance, Credit Balance) with Red (Debit/Pending), Green (Settled), and Blue (Credit) indicators, print, and Excel export.
- **Analytics Report (`Analytics Report`)**: Period-wise (`Day / Week / Month / Year`) sales, purchase, cash flow, and journal analytics with breakdown tables and CSV export.

### 7. System & Security (`Settings`)
- Financial/calendar year switcher & previous-year editing protection (`YearRestrictionDialog`).
- Company profile, logo upload (with background cleanup), GST turnover baseline, and Wholesale print header settings.
- Role-based admin authentication (`admin` / `superadmin`), change password modal, and PWA install support.

---

## Project Structure

```text
thulasi-billing/
├── index.html                        # Vite HTML entry
├── package.json                      # Frontend & monorepo scripts
├── vite.config.ts                    # Vite config & /api dev proxy
├── ecosystem.config.cjs              # PM2 config (Port 5037, thulasi-billing-api)
├── deploy.sh                         # One-command VPS deploy script
├── VPS_DEPLOYMENT_GUIDE.md           # Full Ubuntu VPS setup guide
├── nginx/
│   └── thulasibilling.gemshine.tech.conf  # Nginx reverse proxy & SPA config
│
├── src/                              # Frontend (React 19 + TypeScript + MUI)
│   ├── App.tsx                       # Root routing & tab state
│   ├── services/
│   │   ├── api.ts                    # Centralized REST API client
│   │   └── chitApi.ts
│   ├── components/
│   │   ├── Navbar.tsx                # ERP menu bar & responsive mobile drawer
│   │   ├── ParticularsPage.tsx       # Estimate & Wholesale billing engine
│   │   ├── WholesalePage.tsx         # Wholesale billing wrapper
│   │   ├── GstBillPage.tsx           # GST Tax Invoice billing
│   │   ├── ProductsPage.tsx          # Retail product catalog
│   │   ├── ProductPriceMapPage.tsx   # Dual-rate (Estimate & Wholesale) Price Map UI
│   │   ├── PriceMapMasterPage.tsx    # Price map list manager
│   │   ├── AllCustomersPage.tsx      # Retail customer directory
│   │   ├── PurchaseEntryPage.tsx     # Purchase & inward stock
│   │   ├── CashEntryPage.tsx         # Cash receipt/payment vouchers
│   │   ├── JournalEntryPage.tsx      # Journal vouchers
│   │   ├── DespatchPage.tsx          # Transport & LR tracking
│   │   ├── SalesPage.tsx             # Reports container (Day Book / Sales / Analytics)
│   │   ├── DayBookView.tsx           # Consolidated Day Book
│   │   ├── AnalyticsReportView.tsx   # Analytics dashboard
│   │   ├── SettingsPage.tsx          # Firm & year configuration
│   │   └── wholesale/                # Wholesale Customer & Ledger System
│   │       ├── WholesaleCustomersPage.tsx
│   │       ├── WholesaleCustomerFormModal.tsx
│   │       ├── WholesalePaymentsPage.tsx
│   │       ├── WholesaleLedgerPage.tsx
│   │       ├── WholesaleOutstandingPage.tsx
│   │       ├── WholesaleSubNavBar.tsx
│   │       └── wholesaleFormatters.ts
│   ├── types/                        # Shared TypeScript definitions
│   └── utils/                        # Print HTML, PDF share, session, year & price map helpers
│
└── server/                           # Backend (Node.js + Express + TypeScript + Mongoose)
    ├── index.ts                      # Express app & CORS setup
    ├── initVpsDb.ts                  # Database collections, indexes & admin seeder
    ├── config/
    │   ├── db.ts                     # MongoDB connection & retry logic
    │   └── cloudinary.ts             # Optional Cloudinary upload integration
    ├── models/                       # Mongoose schemas (WholesaleCustomer, CustomerTransaction, CustomerPayment, Particular, Product, PriceMap, Transaction, etc.)
    ├── controllers/                  # Business logic & ledger controllers
    ├── routes/                       # Express API routes
    ├── middleware/                   # Error handler
    └── utils/
        ├── ledgerUtils.ts            # Retail ledger recalculation
        ├── wholesaleLedgerUtils.ts   # Wholesale ACID/optional-txn ledger engine
        └── yearUtils.ts              # Date/year parsing & backfill
```

---

## Local Development Setup

### Prerequisites
- Node.js `v20+`
- MongoDB running locally (`mongodb://127.0.0.1:27017`) or MongoDB Atlas URI

### Environment Variables
1. Copy `.env.example` to `.env` in the root folder.
2. Copy `server/.env.example` to `server/.env` and configure `PORT`, `MONGODB_URI`, `JWT_SECRET`, and `CORS_ORIGIN`.

### Install Dependencies
> Note: `xlsx` is installed from SheetJS CDN (`0.20.3`). If npm blocks remote tarballs (`EALLOWREMOTE`), run `npm config set allow-remote true` first.

```bash
npm install
npm --prefix server install
```

### Run Commands (from project root)
```bash
# Run both Vite frontend (5173) and Express backend together
npm run dev:all

# Run frontend only
npm run dev

# Run backend only
npm run dev:server

# Build frontend & backend for production
npm run build:all

# Initialize / seed VPS MongoDB collections & default admin
npm --prefix server run init:db

# Lint frontend
npm run lint
```

---

## Production VPS Deployment Summary
Detailed step-by-step instructions are in [VPS_DEPLOYMENT_GUIDE.md](VPS_DEPLOYMENT_GUIDE.md):
- **PM2**: `pm2 start ecosystem.config.cjs --env production` (runs backend on port `5037`)
- **Nginx**: Uses `nginx/thulasibilling.gemshine.tech.conf` to serve `dist/` and proxy `/api/` to `127.0.0.1:5037`
- **SSL**: `sudo certbot --nginx -d thulasibilling.gemshine.tech`
- **Updates**: Run `bash deploy.sh`
