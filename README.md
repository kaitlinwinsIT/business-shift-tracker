# Shift Ledger / Stock Control (Web + Mobile)

Expo app that covers shift ledger entry, stock/resupply requests, manager approvals, trade sign-offs, and penalties. Ready for Supabase backend and Twilio notifications; runs locally with offline persistence (AsyncStorage).

## Quick start
```
npm install
npm run web   # or: npm run start (Expo Go / device)
```

## Env (optional for Supabase/Twilio)
Copy `.env.example` to `.env` and fill:
- `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY`
- (For notifications) `TWILIO_*`, `MANAGER_PHONE`

## Roles included
- Admin: Tech Admin (you)
- Manager: Chantelle (only approver)
- Employees: Red, Grumpy, Wes, Top, Lee

## Features
- Shift ledger: IN / OUT / SOLD / $$$ rows matching the provided sheet; manager authorization + notes + merch area.
- Stock/resupply requests: employees submit, Chantelle approves/denies.
- Trades: employee → employee, always requires manager signature.
- Penalties: manager can apply end-of-day deduction per shift.
- Summary view of shifts, stock flow, trades.
- Offline-first via AsyncStorage; Supabase-ready plumbing.
- Transparency: when Admin signs in, a 6-digit code is generated; if `MANAGER_PHONE` (and optionally `EXPO_PUBLIC_NOTIFY_URL`) is set it will be sent/logged for Chantelle.

## Where to wire backend
- `src/lib/backend.ts`: swap the local store for real Supabase table calls.
- Add a Supabase Edge Function for Twilio SMS if desired (example shape is noted in env vars).

## Branching (if you want later)
- main: all-in-one
- (suggested) feature/shift-ledger, feature/stock-requests, feature/trades, feature/approvals
