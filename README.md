# Estimate Studio

A self-hosted tool for building, pricing and collaborating on project
estimates — milestones, effort allocation by role, licensing costs, billing
schedules, a drag-to-adjust Gantt chart, and Excel/PowerPoint export.

Built with Next.js 16 (App Router), Prisma + SQLite, and Tailwind CSS.

## Features

- **Estimate builder** — milestones → activities → per-role effort allocation,
  with live cost totals and an editable Gantt chart (drag to move/resize,
  months/weeks/days/quarters views).
- **Licensing & billing** — third-party license line items with margin, and
  percentage- or fixed-amount billing milestones.
- **Auth & roles** — email/password login (JWT session cookie), admin-managed
  user accounts, no self-signup.
- **Collaboration** — share an estimate with specific colleagues as editor or
  viewer; owners/admins manage access per estimate.
- **Comments & mentions** — threaded comments per estimate with `@mention`
  autocomplete limited to actual collaborators.
- **Notifications** — a bell + notification center for mentions, comments,
  shares and change activity, with per-actor throttling so edits don't spam.
- **Revision history & restore** — every change is snapshotted (edits from the
  same user within 15 minutes coalesce into one revision) with a one-click,
  transactional restore to any prior version.
- **Export** — themed Excel workbook (Gantt, effort, licensing, summary
  sheets) and an optional PPTX export that injects the Gantt into your own
  PowerPoint template (see [`Templates/README.md`](Templates/README.md)).

## Getting started

```bash
npm install
cp .env.example .env.local   # set SESSION_SECRET (openssl rand -base64 32)
npx prisma db push
npm run seed                 # creates default roles + an admin user
npm run dev
```

Default seeded admin: `admin@example.com` / `admin123` (override with the
`ADMIN_EMAIL` / `ADMIN_PASSWORD` env vars before seeding). Change the
password after first login.

## Tech stack

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router, Route Handlers) |
| Database | SQLite via Prisma ORM |
| Auth | Signed JWT session cookie (`jose`) + `bcryptjs` |
| Styling | Tailwind CSS v4 |
| Export | `exceljs` (Excel), raw OOXML/`jszip` (PPTX) |

## Project structure

```
src/app/api/            REST-style Route Handlers (estimates, milestones,
                         activities, allocations, licenses, billing,
                         comments, notifications, revisions, users)
src/app/estimates/[id]/ Estimate detail page + Gantt/Comments/History panels
src/lib/                auth, session, per-estimate access control,
                         change-tracking/notifications
prisma/schema.prisma    data model
```
