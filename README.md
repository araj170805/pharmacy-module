# Pharmacy Management System (MERN Stack)

Production-ready Pharmacy Management Module featuring batch-level inventory, FEFO billing with MongoDB ACID transactions, purchase & supplier management, Excel/CSV & PDF/OCR imports with editable verification previews, automated expiry/low-stock alerts, RBAC, and audit logging.

## Architecture Overview

- **Backend**: Node.js, Express, MongoDB + Mongoose, JWT (Access + rotating Refresh tokens), Zod validation, Multer, ExcelJS, csv-parser, pdf-parse, Tesseract.js OCR, PDFKit, node-cron, Swagger (`/api/docs`).
- **Frontend**: React 18, Vite, Tailwind CSS (light mode), React Router, TanStack Query, Axios, React Hook Form + Zod, Lucide React.
- **Future RX Integration**: Designed with `prescriptionRequired` flags on medicines, optional `customerId` & `prescriptionId` fields on `Sale`, `RESERVATION`/`RELEASE_RESERVATION` ledger types, and reusable `GET /api/medicines/:id/availability` endpoints—without implementing Doctor/RX screens now.

## Setup Instructions

1. **Configure Backend Environment**
   Update `backend/.env` with your real MongoDB replica-set connection string and secrets (see `backend/.env.example`):
   - `MONGODB_URI` (e.g., `mongodb://localhost:27017/pharmacy_db?replicaSet=rs0`)
   - `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` (minimum 16 characters)
   - `CLINIC_ID` (e.g., `default-clinic`)
   - `FRONTEND_URL` (comma-separated, exact browser origins; include the deployed frontend origin in production)

   To run MongoDB as a single-node replica set with Docker:
   ```bash
   docker compose up -d
   ```

2. **Install Dependencies**
   ```bash
   npm --prefix backend install
   npm --prefix frontend install
   ```

3. **Run Backend & Frontend**
   ```bash
   npm run dev:backend
   npm run dev:frontend
   ```
   On first visit to `http://localhost:5173`, the Login page detects an empty database and guides you through creating your clinic and initial `SUPER_ADMIN` account.
   The frontend uses Vite's `/api` proxy in development. The backend allows both `localhost` and `127.0.0.1` on port `5173` in non-production environments; production CORS remains restricted to the exact origins configured in `FRONTEND_URL`.

4. **Deploy the Frontend**
   Set `VITE_API_BASE_URL=https://pharmacy-module-qwk1.onrender.com/api` in the frontend hosting provider's build environment. Production builds use this URL by default if the variable is omitted; local development continues using the Vite `/api` proxy.
   The deployed frontend origin is `https://pharmacy-module-eight.vercel.app` (do not include `/login`). Set the backend Render service's `FRONTEND_URL` environment variable to that exact origin, then redeploy the backend so credentialed API requests pass CORS.

5. **Run Automated Tests**
   ```bash
   npm run test:backend
   ```
