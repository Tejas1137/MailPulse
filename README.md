# Email Marketing SaaS Platform (`email-marketing-saas`)

A production-oriented, multi-tenant Email Marketing SaaS platform foundation built with **JavaScript only** (no TypeScript).

This repository completes **Step 1: Project initialization and complete technical foundation setup**. Business modules (campaigns, contacts, templates, automations, AI creation, deliverability, analytics) will be implemented step by step in subsequent phases.

---

## 1. Project Overview

- **Architecture**: Separate frontend and backend apps with a modular monolith backend.
- **API Communication**: REST API (`/api/v1`) with Axios and TanStack Query.
- **Multi-Tenancy**: Account-level isolation using `Account`, `User`, `AccountMember`, `Role`, and `Session` models.
- **Background Jobs**: BullMQ queues backed by Redis (`email-campaign-queue`, `email-scheduling-queue`, `contact-import-queue`).
- **Styling Rule**: Ant Design theme tokens and `ConfigProvider` only (zero custom CSS files, zero Material UI).
- **Language Rule**: Pure JavaScript (`.js` / `.jsx`) throughout frontend and backend (zero `.ts` files).

---

## 2. Technology Stack

### Frontend (`frontend/`)
- Next.js (App Router, JS/JSX)
- React 19
- Ant Design (v6) & Ant Design Icons (`@ant-design/nextjs-registry` for SSR)
- Axios
- TanStack Query (server state)
- Zustand (global client state)
- React Hook Form & Zod
- Recharts (for future analytics)
- Day.js

### Backend (`backend/`)
- Node.js (v20+ recommended; tested with v24.11.1)
- NestJS v11 (JavaScript with Babel + `@Dependencies(...)`)
- Prisma ORM v6
- MySQL 8.4 LTS (configured via Docker Compose)
- Redis 7 & BullMQ v5
- Swagger (`@nestjs/swagger`) at `/api/docs`
- Zod request validation (`ZodValidationPipe`)

---

## 3. Prerequisites (Windows 10 / 11)

- **Node.js LTS** (v20 or v22/v24) and **npm**
- **Docker Desktop for Windows** (with WSL 2 backend) — required to run MySQL 8.4 LTS and Redis locally via `docker-compose.yml`
- **Git** (recommended)
- **VS Code** (recommended)

Verify installations in PowerShell:

```powershell
node -v
npm -v
docker -v
docker compose version
```

---

## 4. Folder Structure

```text
email-marketing-saas/
├── frontend/                  # Next.js App Router (JS/JSX + Ant Design)
│   ├── app/                   # layout.js, page.js, providers.js + 10 placeholder module pages
│   ├── components/
│   │   ├── layout/            # AppLayout.jsx, Sidebar.jsx, Header.jsx, PageHeader.jsx
│   │   └── common/            # Loading.jsx, ErrorMessage.jsx, EmptyState.jsx, ModulePlaceholder.jsx
│   ├── features/              # dashboard/, campaigns/, contacts/, templates/, automations/
│   ├── services/api/          # axiosInstance.js, apiEndpoints.js, healthService.js
│   ├── hooks/                 # useHealth.js
│   ├── store/                 # useAppStore.js
│   ├── utils/                 # formatDate.js, handleApiError.js
│   ├── constants/             # navigation.js, routes.js
│   └── config/                # env.js, theme.js
├── backend/                   # NestJS Modular Monolith (JS only + Babel)
│   ├── src/
│   │   ├── main.js
│   │   ├── app.module.js
│   │   ├── config/            # configuration.js, database.config.js, redis.config.js
│   │   ├── common/            # filters/, guards/, interceptors/, decorators/, middleware/, utils/
│   │   ├── modules/           # auth/, users/, accounts/, contacts/, campaigns/, templates/, automations/, reports/, admin/
│   │   ├── database/          # prisma.module.js, prisma.service.js
│   │   ├── queues/            # queue.module.js, queue.constants.js, redis.service.js, queue.service.js, test-job.runner.js
│   │   ├── workers/           # test-job.worker.js, email-campaign.worker.js, email-scheduling.worker.js, contact-import.worker.js
│   │   └── health/            # health.module.js, health.controller.js, health.service.js
│   └── prisma/
│       └── schema.prisma      # Role, Account, User, AccountMember, Session
├── infrastructure/
│   ├── docker/
│   ├── nginx/
│   └── monitoring/
├── docs/
│   ├── architecture/
│   ├── database/
│   └── api/
├── docker-compose.yml
├── .env.example
├── .gitignore
└── README.md
```

---

## 5. Installation Instructions (Windows PowerShell)

From the project root `email-marketing-saas/`:

```powershell
# Install frontend dependencies
cd frontend
npm install

# Install backend dependencies
cd ..\backend
npm install
cd ..
```

---

## 6. Environment Configuration

Copy the example files to create your local (gitignored) environment files:

```powershell
# Optional Docker Compose overrides (root)
Copy-Item .env.example .env

# Frontend environment variables
Copy-Item frontend\.env.example frontend\.env.local

# Backend environment variables
Copy-Item backend\.env.example backend\.env
```

Review `backend\.env`:

```env
NODE_ENV=development
PORT=4000
FRONTEND_URL=http://localhost:3000
DATABASE_URL="mysql://email_saas_user:email_saas_password@localhost:3306/email_marketing_db"
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=
JWT_SECRET=replace_with_a_long_random_secret_before_enabling_auth
```

Review `frontend\.env.local`:

```env
NEXT_PUBLIC_API_URL=http://localhost:4000/api/v1
NEXT_PUBLIC_APP_NAME=MailPulse SaaS
```

> **Security**: Never commit `.env` or `.env.local` files containing real credentials or secrets.

---

## 7. MySQL 8.4 & Redis Setup (Docker Compose)

Start MySQL 8.4 and Redis from the project root:

```powershell
docker compose up -d
```

Check container status and health:

```powershell
docker compose ps
docker compose logs -f mysql
docker compose logs -f redis
```

Stop containers (keeps data volumes intact):

```powershell
docker compose down
```

Stop containers **and** delete persisted database/Redis data (destructive):

```powershell
docker compose down -v
```

---

## 8. Prisma Setup & Initial Migration

Once MySQL is running and `backend\.env` is configured:

```powershell
cd backend

# Generate Prisma Client
npm run prisma:generate

# Create and apply the initial migration
npx prisma migrate dev --name init_foundation
```

Optional: open Prisma Studio to inspect tables:

```powershell
npm run prisma:studio
```

> **Using XAMPP MariaDB temporarily?** MariaDB 10.4+ uses the same `mysql` provider wire protocol in Prisma, so you can test locally against `mysql://root:@localhost:3306/email_marketing_db` after starting MySQL in the XAMPP Control Panel and creating `email_marketing_db`. For parity with production, prefer MySQL 8.4 via Docker Compose.

---

## 9. Frontend Setup & Commands

```powershell
cd frontend

# Development server (http://localhost:3000)
npm run dev

# Production build
npm run build

# Run production build
npm run start
```

---

## 10. Backend Setup & Commands

```powershell
cd backend

# Development server with auto-reload (http://localhost:4000)
npm run start:dev

# Compile JavaScript via Babel into dist/
npm run build

# Run compiled production server
npm run start:prod
```

---

## 11. BullMQ Queue Test

With Redis running, verify that a test job can be added to `email-campaign-queue` and processed by a worker (does **not** send real emails):

```powershell
cd backend
npm run queue:test
```

---

## 12. How to Run the Complete Project

Open three PowerShell windows inside `email-marketing-saas/`:

1. **Terminal 1 — Infrastructure (MySQL 8.4 + Redis)**:
   ```powershell
   docker compose up
   ```
2. **Terminal 2 — Backend (NestJS)**:
   ```powershell
   cd backend
   npm run start:dev
   ```
3. **Terminal 3 — Frontend (Next.js)**:
   ```powershell
   cd frontend
   npm run dev
   ```

Then open:
- Frontend Landing Page: http://localhost:3000
- Development Dashboard (live health checks): http://localhost:3000/dashboard
- Swagger API Docs: http://localhost:4000/api/docs

---

## 13. How to Test API Endpoints

In PowerShell:

```powershell
# Backend availability (expects HTTP 200)
Invoke-RestMethod -Uri "http://localhost:4000/api/v1/health"

# MySQL connectivity via Prisma (expects HTTP 200 when MySQL is running, 503 otherwise)
Invoke-WebRequest -Uri "http://localhost:4000/api/v1/health/database" -UseBasicParsing

# Redis connectivity (expects HTTP 200 when Redis is running, 503 otherwise)
Invoke-WebRequest -Uri "http://localhost:4000/api/v1/health/redis" -UseBasicParsing
```

Or with `curl.exe`:

```powershell
curl.exe -i http://localhost:4000/api/v1/health
curl.exe -i http://localhost:4000/api/v1/health/database
curl.exe -i http://localhost:4000/api/v1/health/redis
```

---

## 14. Troubleshooting Common Errors

| Issue | Likely Cause | Fix |
| --- | --- | --- |
| `docker: command not found` | Docker Desktop is not installed or not in `PATH` | Install Docker Desktop for Windows and enable WSL 2 backend, then restart PowerShell. |
| Port `3306` already in use | XAMPP MySQL or a local MySQL service is already running | Stop the conflicting service or set `MYSQL_PORT=3307` in root `.env` and update `DATABASE_URL` in `backend\.env`. |
| Port `6379` already in use | Another Redis server is running | Stop it or change `REDIS_PORT` in `.env` and `backend\.env`. |
| `/api/v1/health/database` returns `503` | MySQL is stopped, credentials mismatch, or DB does not exist | Confirm `docker compose ps`, verify `DATABASE_URL` in `backend\.env`, and run `npx prisma migrate dev`. |
| `/api/v1/health/redis` returns `503` | Redis is stopped or password mismatch | Confirm `docker compose ps` and match `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` in `backend\.env`. |
| CORS error in browser | `FRONTEND_URL` does not match the frontend origin | Set `FRONTEND_URL=http://localhost:3000` in `backend\.env` and restart the backend. |
| PowerShell blocks `npm` scripts | Execution policy restriction | Run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` or use `npm.cmd`. |
| Prisma Client not found | `prisma generate` has not run yet | Run `cd backend; npm run prisma:generate`. |
