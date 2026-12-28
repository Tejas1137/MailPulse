# Architecture Documentation

## Overview

`email-marketing-saas` is a multi-tenant Email Marketing SaaS platform built with:

- **Frontend**: Next.js (App Router, JavaScript/JSX), Ant Design (zero custom CSS), Axios, TanStack Query, Zustand, React Hook Form, Zod, Recharts, Day.js.
- **Backend**: NestJS modular monolith (JavaScript with Babel + `@Dependencies(...)`), Zod validation, Swagger (`/api/docs`), Prisma ORM, BullMQ + Redis.
- **Database**: MySQL 8.4 LTS (`email_marketing_db`) with UUID primary keys and account-level tenant isolation.
- **Background Jobs**: BullMQ queues (`email-campaign-queue`, `email-scheduling-queue`, `contact-import-queue`) backed by Redis.

## Multi-Tenancy Strategy

All customer-owned records are scoped to an `Account` (`account_id`). Users join accounts through `AccountMember` with an assigned `Role`. Active sessions track both `user_id` and `account_id`.
