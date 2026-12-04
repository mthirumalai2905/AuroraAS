# Aurora Equity

Marketing site and stakeholder portal for Aurora Equity, a Nordic finance and equity group.

Built with Next.js 16 (App Router), React 19, Tailwind CSS v4, Motion and Lenis.

## Getting started

```bash
npm install
npm run dev
```

Open http://localhost:3000.

## Stakeholder portal

Sign in with Clerk at `/sign-in` (new users at `/sign-up`). Write access is limited to the emails in `WRITE_ALLOWED_EMAILS` in `lib/auth.ts`.

## Scripts

- `npm run dev`: development server
- `npm run build`: production build
- `npm run start`: serve the production build
