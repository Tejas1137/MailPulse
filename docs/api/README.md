# API Documentation

- Base URL: `/api/v1`
- Interactive Swagger UI: `http://localhost:4000/api/docs`

## Step 1 Endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/v1/health` | Backend availability & metadata |
| GET | `/api/v1/health/database` | MySQL connectivity check via Prisma |
| GET | `/api/v1/health/redis` | Redis connectivity check via PING |
