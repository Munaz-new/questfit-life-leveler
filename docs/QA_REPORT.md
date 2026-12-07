# QuestFit 1.18-rc1 verification

## Release decision

Internal Android test candidate. Stable publication is on hold. The browser tests used isolated guest profiles and synthetic records. No production data was changed. An Android device did not appear in the Android Debug Bridge device list. This host has no installed emulator or system image. APK signature verification checks package integrity and does not establish Android usability.

## Reproduced defects and changes

| Observation | Cause and change | Evidence |
|---|---|---|
| A new guest selected Biceps and saw zero recommendations | The equipment filter correctly excluded bar and towel exercises, but there was no compatible curl. A self-resisted curl now participates in the same catalog, selector, editor and player as other exercises. | Observed the empty state before the change. Biceps Focus rendered afterward using the guest’s equipment. |
| Multi-muscle recommendations ignored earlier selections | The UI supplied only the last selected target. The generator now accepts the selection and filters plans for coverage. | Selected back and biceps, previewed and edited the sequence, saved it, reloaded, started and resumed it. |
| Start was disabled during an existing workout without a nearby recovery action | The session guard was intentional. The recommendations now link directly to the active workout. | Followed the resume link back to the player. |
| Removing a saved body measurement immediately deleted it | The handler changed storage without confirmation. Added confirmation for body measurements, Mirror measurements and nutrition diary entries. | The cancellation test failed before the fix. Weight and waist passed cancellation, confirmed removal and reload checks afterward. Mirror and nutrition deletion were reviewed in source. |
| Repeated photo selection retained preview resources | The upload sheet allocated object URLs without releasing them. It now releases each previous URL on replacement or closing. | Reviewed effect cleanup. No long-duration heap benchmark was performed. |

A source review also found that account sign-out resets local workout state. The existing reset now requires confirmation that names the affected data. Credentialed sign-out still requires an end-to-end test.

## Automated and visual coverage

- The recommendation matrix exercised 1,512 combinations of 14 muscles, three levels, twelve equipment settings and three durations. It checked equipment compatibility, target coverage, unique valid moves and duration bounds. No combination returned an empty plan with the current catalog.
- The 360 × 800 browser test tapped the actual map for every muscle, previewed a full-gym recommendation, started the workout, reloaded the player and completed it. History contained exactly one additional session after each completion and reload. The test also edited a mixed routine and resumed an active workout.
- Mobile records tests covered guest onboarding, weight and waist entry, cancellation and deletion, journal save and pin, empty exercise search, favorites after reload, Progress Mirror opt-in and saving a synthetic image while the browser was offline, and the Gym Studio first rendered frame and return link.
- The 390 × 844 appearance suite visited Home, Profile, Library, Body, Plans, Progress, History, Coaching, Nutrition, Journal, Quests, Progress Mirror, Workout Tools and Workout. It checked new-install Light, Gruvbox, system appearance changes, search fields and dropdown colors. The reviewer inspected the 45 resulting screenshots, including the Skills section.
- Source checks included the workout completion guard, history update, grouped muscle metadata, photo storage in IndexedDB, deletion handlers, Android backup settings, WebView file access and the local APK packaging path. The tracked filename check found the example environment template and no keystore or private signing-key file. A pattern scan for common private-key headers, AWS key IDs and GitHub personal tokens returned no matches outside the bundled Flutter client. Repository history was outside this scan.

## Remaining acceptance checks

Physical or emulated Android installation, upgrade over existing data, process death, native file picking, system bars and Android Back remain open. Real account sign-in, cross-account isolation on a shared device, offline cold start, exhaustive control-by-control testing, assistive technology, all contrast states and sustained low-memory use remain unverified. The embedded Gym Studio retains its own theme. The first-frame check does not cover every Studio control. Rank thresholds, achievements, weekly schedules and all timer transitions have not received exhaustive behavioral coverage. Passing browser tests is insufficient for stable release approval.

## Reproduction

Build the app and serve the production output. Set PREVIEW_URL to its local URL and CHROMIUM_PATH to an installed Chromium browser. Make playwright-core available on NODE_PATH. Run scripts/test-muscle-session.cjs, scripts/test-mobile-records.cjs and scripts/test-appearance.cjs with Node. Set SCREENSHOT_DIR to retain the appearance screenshots. Run the independent generator checks with node scripts/test-coach-matrix.mjs.

## Final candidate checkpoint

The guided-session regression passed on the local production build. It cancelled “Start fresh”, resumed from Home after reload, completed the workout and verified saved XP. This run did not enter a rest interval. TypeScript and the whitespace check passed. All 154 production client assets matched the locally signed APK byte for byte, including the unfinished-workout discard confirmation. Android v2 and v3 signature verification passed. The connected-device list was empty on December 7, 2026. Stable publication remains on hold.
