# LevelUp Life

**Turn your real life into character progression.**

LevelUp Life is a mobile-first fitness web app that combines adaptive home workouts, daily quests, and RPG-style progression. Plans respond to a user's lifestyle, available time, equipment, energy, and recent activity.

## Install QuestFit on your phone

**Android 7 or newer.** [Download the signed QuestFit 1.18 APK](https://raw.githubusercontent.com/Munaz-new/questfit-life-leveler/main/downloads/QuestFit-1.17.apk) on your phone. Open the downloaded file and tap **Install**. If Android asks, allow your browser or file manager to install this app. The training interface opens from the APK. Online features and additional exercise media use the internet. Install this version over your existing installation to keep your guest progress. Guest progress is stored separately from your browser.

**iPhone.** Open [QuestFit](https://questfit-life-leveler.vercel.app/) in Safari. Tap **Share → Add to Home Screen**, enter **QuestFit**, and tap **Add**. If Safari offers **Open as Web App**, enable it before adding. Launch QuestFit from its Home Screen icon.

The [Android source](android/) and [iPhone Xcode project](ios/) are included for developers. The iPhone project requires Xcode on a Mac and Apple signing for device distribution.

## Features

- **Lifestyle onboarding** — collect fitness goals, routine, equipment, and motivation preferences.
- **Adaptive daily plans** — generate and adjust missions using local rules and activity history.
- **Guided workouts** — follow warmups, exercise sets, rest timers, and cooldowns.
- **Character progression** — earn XP, gain levels, develop skills, and track streaks.
- **Exercise library** — browse exercise details and demonstrations from supported media providers.
- **Progress Mirror** — save photos, measurements, and achievements on this device. Use **Export backup** before uninstalling or clearing storage. **Restore backup** merges Mirror entries from that file; backups contain private photos.
- **Authentication** — sign in with email/password or Google through Supabase.
- **Responsive interface** — mobile navigation, visual themes, and a web app manifest.

The adaptation engine is rule-based and runs locally. It does not require an external AI API key.

## Hunter’s Gate rewards and backups

Special quest XP is separate from the 160 XP daily workout cap. Each offer counts against its assigned Monday–Sunday week in the Gate’s saved timezone, even if the quest clears the following week. An assigned week has two offer IDs and a maximum of 1,000 bonus XP. Gate rewards and the final workout are saved in the same profile snapshot. Older Stage A completions stay recorded as they were earned.

A private backup restores a snapshot, including its XP balances and reward receipts. Restoring an older offline file can roll progress back and make an offer playable again if its window is still open. Replaying it earns against the restored balance. A later backup containing the receipt blocks a second award for that offer. QuestFit has no server ledger to reconcile separate devices or deliberate offline storage or clock changes. Keep your latest backup to retain your most recent progress.

New S-Rank clears award 250 Hunter Coins and an Epic Chest. New Legendary clears award 500 coins and a Legendary Chest. Earlier clears keep their original rewards. Coins are totaled from the saved transaction ledger.

| Chest | Rare | Epic | Legendary | Mythical |
|---|---:|---:|---:|---:|
| Epic | 45% | 40% | 14% | 1% |
| Legendary | 0% | 60% | 35% | 5% |

Each chest contains one cosmetic. Within each rarity, its emblem, frame, aura and collectible are equally likely. QuestFit seals the result when the quest reward is saved, and opening the chest adds it to the collection. Duplicates increase the owned count. They grant no coins or replacement rolls. The profile can display one emblem, one frame and one aura. Collectibles stay in Inventory. Chests are earned through play and have no purchase or reroll option.

Backups made after a chest is earned retain its sealed result. Restoring a file saved before the award removes the subsequent coin, chest and collection records along with other newer progress. An eligible quest replay after that rollback can produce a new chest result. A backup saved before opening an already earned chest retains the same item when opened again.

Open Hunter Hub from Progress for the Gate, Inventory, Store and achievement titles. Store prices are fixed in Hunter Coins. Each unique purchase creates one ledger debit that also serves as the ownership receipt. Store cosmetics affect the profile. Achievement titles unlock from recorded Gate clears and are separate from the E–EX rank system. The unlock date comes from the clear that reached the milestone. Older Stage A clears count when their recorded completion and workouts are still available.

Restoring a backup saved before a purchase restores the old balance and removes that purchase. A restored file containing the debit already owns the item and blocks a repeat purchase. Separate offline copies cannot reconcile purchases made independently.

## Technology

- **Application:** React 19, TypeScript, TanStack Start, and TanStack Router
- **UI:** Tailwind CSS 4, Radix UI, Lucide icons, and Recharts
- **Data and authentication:** Supabase and TanStack Query
- **Build and server:** Vite 8 and Nitro
- **Package management:** npm with a committed lockfile

This repository contains a web application, not a React Native or Expo application.

## Getting started

### 1. Install prerequisites

Use Node.js **22.12 or newer** and npm. A Supabase project is required for authentication and backend features.

### 2. Clone and install

```sh
git clone https://github.com/Munaz-new/questfit-life-leveler.git
cd questfit-life-leveler
npm ci
```

### 3. Configure the environment

```sh
cp .env.example .env
```

Fill in the following values from your Supabase project:

```dotenv
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_PUBLISHABLE_KEY=your-publishable-key
```

The `VITE_` values are public configuration included in the browser build. The corresponding `SUPABASE_` values configure server-side access. Use a publishable key, never a service-role or secret key, in these fields. Local `.env` files are excluded from Git.

### 4. Prepare Supabase

1. Apply the SQL files in [`supabase/migrations`](./supabase/migrations) to your project in timestamp order, using the Supabase CLI or SQL Editor.
2. Configure email authentication and the project's Site URL.
3. For Google sign-in, enable the Google provider and supply your Google OAuth credentials.
4. Register the callback URL shown by Supabase in your Google OAuth configuration.
5. Add your application's `/auth` URL to the allowed Supabase redirect URLs, including the local development URL when needed. For the Android system-browser sign-in flow, also allow the exact redirect URL `app.questfit.mobile://auth/callback`. Rebuild web assets after setting the two public Vite variables. Android file-picker access to Drive is separate from sign-in.

A new database needs its own migrations and configuration. Existing users, files, and application data are not transferred automatically.

### 5. Start development

```sh
npm run dev
```

Open the local URL printed by Vite. Use that origin when configuring development authentication redirects.

## Development commands

```sh
npm run dev        # Start the development server
npm run build      # Create the production build
npm run build:dev  # Build using development mode
npm run preview    # Preview the built application locally
npm run lint       # Run ESLint
npm run format     # Format the repository with Prettier
npx tsc --noEmit   # Check TypeScript types
```

## Project structure

```text
public/                    App icons and web app manifest
src/
  components/              Application and shared UI components
  integrations/supabase/   Supabase clients, auth middleware, and types
  lib/leveluplife/
    assets/                Exercise media providers and asset handling
    day/                   Adaptive daily plans and history
    engine/                Workout generation and XP calculations
    exercises/             Exercise library and recommendations
    store.tsx              Application state and browser persistence
    progressMirror.ts      Progress photos and measurement data access
  routes/                  File-based pages, layouts, and navigation
  server.ts                Server entry point
supabase/migrations/       Database and storage setup
vite.config.ts             Vite, TanStack Start, and Nitro configuration
```

## Data and current limitations

- Core application state, including XP, quests, and workout progress, is persisted in browser local storage. Do not assume all progress is synchronized between devices.
- Supabase supplies optional account authentication.
- Guest mode supports onboarding, quests, workouts, and local progress. Guests can enable Progress Mirror directly. Browser and Android app storage are separate.
- Some exercise media comes from external providers and requires an internet connection.
- A web app manifest is included; full offline operation is not implemented.

## Deployment

Build the application:

```sh
npm ci
npm run build
```

The build creates Nitro output in `.output/`. Deploy that output to a compatible server host. For the default Node server output:

```sh
node .output/server/index.mjs
```

Set the public `VITE_SUPABASE_*` variables before building and the `SUPABASE_*` variables in the server environment. Update Supabase's Site URL and allowed redirects to match your production domain.

This application uses server functionality and should not be deployed as only a static folder. `npm run preview` is intended for local verification.

## Contributing

1. Create a branch for your change.
2. Keep changes focused and describe the resulting behavior.
3. Run TypeScript checks, lint, and a production build.
4. Open a pull request with a summary and verification details.

## License

LevelUp Life is licensed under [GPL-3.0-only](./LICENSE). Based on GymMane by InlitX. See [GymMane's additional terms](./public/gymmane/ADDITIONAL_TERMS.md) and [asset credits](./public/gymmane/CREDITS.md) for the notices that apply to imported material. Third-party dependencies retain their own licenses.
