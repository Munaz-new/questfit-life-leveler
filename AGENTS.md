For UI changes, follow [the QuestFit design system](DESIGN.md) and [accessibility guidelines](docs/DESIGN_GUIDELINES.md).

## Manual Git and GitHub control

These restrictions supersede earlier requests to automate Git or GitHub actions, publish releases, or deploy applications. Follow them for all current and future work on this project.

- Develop and modify code, fix bugs, improve UI/UX, run tests and production builds locally, and generate local APKs and other build artifacts. You may inspect Git status, diffs, and history.
- Without the user's explicit permission, do not run `git add`, `git commit`, `git push`, `git merge`, or `git rebase`. Do not create or merge pull requests, publish GitHub releases, deploy to production, or change Git author information.
- Leave completed changes in the local working directory, including changes to this file. The user handles staging, committing, pushing, and publishing.
- After each task, report the changes, list modified files, report test and build results, and suggest a commit message and Git commands for the user to run manually. Do not execute those commands.
