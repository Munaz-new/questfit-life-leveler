# QuestFit design system

Workout actions and exercise demonstrations take priority. Use the platform sans-serif stack, readable body text, generous section spacing, and compact labeled navigation. Keep the current direct routes to training, plans, records and settings. Group related rows under a heading with subtle separators. Reserve filled surfaces for controls, media and distinct tasks.

## Appearance

QuestFit Light is the fallback for an absent preference, preserving existing users' teal appearance. System Default follows the device, including changes while the app is open. Apple Light, QuestFit Light and Gruvbox Dark choices persist. Gameplay modes control coaching, progression and vocabulary independently of color.

| Semantic role | QuestFit Light | Apple Light |
|---|---|---|
| Canvas | #FFFFFF | #FFFFFF |
| Secondary surface | #F5F5F7 | #F5F5F7 |
| Text | #1D1D1F | #1D1D1F |
| Supporting text | #636366 | #636366 |
| Separator | #E5E5EA | #D1D1D6 |
| Accent | #006B61 | #007AFF |
| Filled action and focus | #006B61 | #005ECB |
| Selected navigation glass | Teal tint | #E8F2FF |
| Streak flame | #FF9500 | #FF9500 |
| Completed activity | Existing success color | #34C759 |

Use semantic surface and foreground pairs for sheets, menus and buttons. Separators are decorative. Interactive boundaries and focus indicators need stronger contrast. Use solid accent progress fills for XP, levels, charts and skills. Pair meaningful status colors with labels. Preserve the original exercise illustrations. Keep motion brief, respect reduced motion and avoid decorative glow.

In Apple Light, use `--primary` for the #007AFF accent, `--action-primary` for filled white-label controls, and `--accent-text` for blue text on white. Draw surfaces, controls, charts and selection states from the shared appearance tokens. Keep semantic success, warning, error, muscle-map and streak colors distinct from the primary accent. Preserve the existing dashboard structure and animation timing.

Follow the [accessibility and testing guidelines](docs/DESIGN_GUIDELINES.md). Design references include the [community Apple DESIGN.md](https://github.com/HU-UH/awesome-design-md/blob/main/design-md/apple/DESIGN.md), [Apple HIG](https://developer.apple.com/design/human-interface-guidelines/), [Color](https://developer.apple.com/design/human-interface-guidelines/color) and [Dark Mode](https://developer.apple.com/design/human-interface-guidelines/dark-mode).

## Mobile controls and surfaces

Use platform sans-serif for headings and controls. Give page titles a tighter line height and tracking, and use quieter supporting text to keep the workout action prominent. Align icons to a common size within each control group.

Use 16 px corners for cards and 12 px corners for utility buttons and form controls. Use capsules for the main workout action and search. Standard controls should offer at least 44 px of touch height, with a visible keyboard focus outline. Keep native dropdowns and group search icons, input and clear action on one surface.

Use flat secondary surfaces and quiet separators. Retain stronger edges on fields and overlays, and keep image scrims where they protect text contrast. Keep press feedback brief and suppress scale changes when reduced motion is requested.

## Workout selection and saved records

Show a reachable resume action beside unavailable start controls when a workout is in progress. Support map taps and labeled muscle buttons. Preview the exact sequence used by the player. Use a confirmation that names the saved record before deleting it. Verify cancellation preserves the record after reopening the screen.

## Floating mobile navigation

The four primary tabs use a single floating, frosted control above scrolling content. Keep one shared capsule aligned with the active route and animate its position with a short spring-like easing. Use the current theme accent for selected icons and labels, with readable foreground colors on the glass. Preserve 44 px or larger touch targets, keyboard focus rings, and bottom safe-area clearance. Keep the surface opaque when backdrop blur is unavailable, and remove motion when the user prefers reduced motion. Keep the desktop navigation layout and content cards outside this glass treatment. Mode and Settings controls and dialog dismiss buttons may use the same restrained material. [Apple Materials](https://developer.apple.com/design/human-interface-guidelines/materials), [Apple Color](https://developer.apple.com/design/human-interface-guidelines/color).
