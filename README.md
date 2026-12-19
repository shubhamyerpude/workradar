# WorkRadar

One morning view for an engineering manager: what needs you today, what happened, and who is blocked, instead of checking Slack, Jira, GitHub and email separately.

**Live app:** https://workradar-teal.vercel.app

## Run it
Open `app/index.html` in Chrome or Edge. There is nothing to install. An internet connection is only used to load the fonts.

## What to try
1. Dashboard: read the brief, then select Start morning triage.
2. Priority Feed: filter by priority, owner, status or age.
3. Open an item to see its score and why it ranks there.
4. Team: see who is blocked, and nudge or assign.
5. Activity: the last 24 hours in order.
6. Search: the icon beside the bell, or press `/`.
7. System messages: the empty, error and loading states.

To start fresh, open the account menu (bottom left), then Demo tools, then reset the demo data.

## Good to know
- All data is made up. Nothing connects to Slack, Jira, GitHub or email.
- The "AI" summaries and scores come from visible rules, not a live AI model.
- Your changes are saved in your own browser.

## Files
- `app/index.html`: page frame and menu
- `app/styles.css`: the look, including night mode and phone layout
- `app/data.js`: the mock data
- `app/app.js`: scoring, summaries, screens and actions
- `docs/`: PRD, AI workflow, architecture and acceptance tests

## Design
- [Figma file](https://www.figma.com/design/jYyG8lHW6PsLasZlIuC73Z/WorkRadar-UX-design)
- [Clickable prototype](https://www.figma.com/proto/jYyG8lHW6PsLasZlIuC73Z/WorkRadar-UX-design?node-id=1-119&starting-point-node-id=1%3A119&scaling=scale-down-width&content-scaling=fixed&hide-ui=1)
