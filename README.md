# Daybreak

A mobile-first family budget planner for Bangladeshi households. The Next.js website and offline Android build share the React interface and budget calculations. The website keeps monthly plans and expenses in SQLite through libSQL. Android uses private WebView storage on that device.

## Running locally

Use Node.js 24 and npm. From the project root run

```sh
npm ci
npm run dev
```

Open [localhost on port 3000](http://localhost:3000). The first visit creates the database and a sample household automatically. Use the same browser profile and hostname on later visits. Only run one server at a time in this directory.

For a production build and local preview run

```sh
npm test
npm run typecheck
npm run build
npm start
```

The local database defaults to `daybreak.db`. It is ignored by Git. The app does not require remote fonts, API keys, a separate database server or an AI service.

## Trying the product

1. Tap the amount under **Left to spend today** to see the calculation. Switch languages and themes in the header.
2. Use **Bazar** or enter **বাজার ৮৫০** in the expense sheet. A Web Speech microphone is available in supported browsers with permission. Try **rickshaw 50**, **মাছ ২৫০+৮০** or **napa 120**. The local keyword parser suggests a category. You can change the amount, category, member and date before saving.
3. Tap the grocery warning, choose **Move money here** and confirm a transfer. Only unspent money in another category can be moved. This changes both limits without changing the family's total. History is under **Budgets**.
4. Tap a purchase to edit or delete it. **See all** opens the current month's searchable ledger. The web version exports the filtered rows to UTF-8 CSV.
5. Use **Family** to assign names, change monthly income and savings, reset sample data or clear the sample to begin your own plan. A new personal plan starts with zero allocations. Set income first, then create bills and edit each spending limit. Starting a personal plan disables the sample reset.
6. On desktop press Ctrl+K or Command+K to record a purchase. On supported mobile browsers use the browser installation option or the Family installation button when offered.

## Budget rules

The app uses integer taka and the Bangladesh calendar date. A new month carries the last plan forward, clears paid flags, and starts a new ledger. Previous web months stay in the database. The UI and export cover the current month.

The monthly pool is income less fixed bills and savings. Paying a reserved bill changes its status without deducting it twice. The daily allowance divides the balance at the start of the day across the remaining days, including today, rounded down. The home figure subtracts today's purchases once. Overspending is recorded and flagged so the ledger can reflect real purchases.

## Storage and deployment

Each browser receives a random HTTP-only cookie. The server hashes it to select the household. Family members are spending labels within that household. Clearing the cookie loses browser access to its data. There is no account recovery or cross-device login. The browser also caches the last budget in local storage for offline viewing. Web writes require a connection.

For a demo deployment from GitHub, import this project into a Next.js Node host. Use a persistent writable volume with a single application instance for local SQLite. For serverless hosting such as Vercel, create a hosted libSQL database and set `DATABASE_URL` to the database's `libsql://` URL and `DATABASE_AUTH_TOKEN` to its private write token. Keep both server-side. Deploy with the default Next.js preset and HTTPS. The schema initializes on the first request. No cloud resources or public hosting are provisioned by this project.

The app is a hackathon build. Add authenticated household membership, backup and recovery, abuse controls and a privacy review before handling sensitive production records.

## Android

The web **Family** screen links to [daybreak.apk](public/downloads/daybreak.apk). This sideloadable preview is signed with a local development key and is separate from the web household. The APK has no network permission. Clearing Android app storage or uninstalling removes local data. Web speech, browser installation and CSV download are web-only. Use a current Android System WebView.

To rebuild on Windows install Android SDK platform 35, build-tools 35.0.0 and a JDK such as Android Studio's bundled runtime. Set `ANDROID_HOME` and `JAVA_HOME` if installed outside the standard locations. Run `npm run apk`. The script bundles the shared React interface locally, builds the Android wrapper, signs it with a preview key under `%LOCALAPPDATA%\DaybreakBudget` and verifies the signature. Keep the key for local updates. Use a separate private release key for distribution.

## Project layout

- `app/Planner.tsx` contains the bilingual interface, charts and sheets.
- `lib/budget.ts` validates operations and implements shared financial rules.
- `app/api/household/route.ts` handles browser sessions and server validation.
- `lib/database.ts` stores one plan per household and month alongside a separate expense table. Transactions and version checks reject competing changes.
- `tests/budget.test.ts` exercises calculations, validation, parsing and the SQLite integration.
- `android/` contains the offline Android wrapper and build script.
- `design/` holds the original local mockups and stays outside the application and Git.

DM Sans and Hind Siliguri are bundled with their licenses in `public/fonts`. Interface icons use Lucide.

