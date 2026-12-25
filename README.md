# Trackcou

A task tracker for two: daily routines, monthly and long-term goals, and a friendly weekly race.

React, TypeScript and Vite, with Supabase for logins and data, hosted on Vercel.

## Run it

Needs Node 26.

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill it in
3. `npm run dev`

`npm test` checks the database security rules against an in-process Postgres. No Docker or Supabase project needed.

## Where things are

- `src/` the app
- `supabase/migrations/` database tables and security rules
- `tests/` security rule tests
- `design/demo.html` the clickable design demo, with sample data. Open it in a browser.

## Security

The rules live in the database, not the screens: each person can change only their own data, a partner can read what is shared, and private items are never sent to the partner. Any new table needs row level security, explicit grants and tests.
