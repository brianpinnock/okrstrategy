# OKRStrategy

**Open-source OKR and KPI platform for teams that want strategy and execution in one place.**

> Status: early and moving fast (v0.2). Usable by small teams today; expect changes between versions.

OKRStrategy keeps the whole chain in one place: why you exist, the strategy, this year's goals, this quarter's objectives, this week's actions and the KPIs that tell you whether it is working. It is built around focus: a hard limit on active objectives, one top priority, a scored backlog and a "not doing" list.

![The dashboard for one team: its top priority, the year's goals and Grok's check-in brief](docs/screenshots/dashboard-checkin-brief.png)

## What it does

- **OKRs** – company and team objectives with measurable key results, must-hit or stretch, scored before they start and graded when they close.
- **Strategy** – purpose, values and a long-term goal, a diagnosis and guiding policy, where to play and how to win, all linked down to annual goals and quarterly objectives.
- **Focus** – five objectives a quarter per team, one top priority, a scored candidate list and a "not doing" list with reasons.
- **Check-ins** – weekly progress and confidence scores, with warnings when confidence falls.
- **KPIs** – the numbers that run the business, with targets, thresholds, owners and trends.
- **Weekly team meeting** – an agenda built from the team's data (last week's commitments, the scoreboard, what needs attention), a ranked issues list closed with written decisions, and this week's commitments.
- **Decision log** – numbered decision records, locked once decided and replaced rather than edited, with a later look back that judges the call apart from the result.
- **Strategy check and risks** – rule checks for the signs of a weak strategy, pre-mortems on objectives, and a scored risk list.
- **Assumptions** – what would have to be true for the strategy to work, each with a test, a confidence level and an optional KPI tripwire.
- **Strategy history** – dated, read-only versions of the strategy, what changed between any two, and each closed period's plan set against what actually happened.
- **Grok** – drafts OKRs from a sentence, checks drafts and the strategy, suggests pre-mortem reasons and assumptions, and writes short briefs on KPI trends, check-ins and the weekly meeting's agenda (see below).
- **Self-host** – run it on a laptop with nothing else installed, or on a server with PostgreSQL and Docker.

## Built with Grok

Grok, through the [xAI API](https://docs.x.ai), does nine jobs in OKRStrategy. Each one uses structured output (a JSON schema), so the app always gets back data it can check, and each is optional: without an `XAI_API_KEY` the rest of the app works as normal.

| Feature | Where | What Grok does | Code |
| --- | --- | --- | --- |
| **Draft with Grok** | New objective | Turns one sentence into an objective and 2–4 measurable key results with start and target values, for you to edit before saving. | [`draftOkr`](src/lib/grok.ts) |
| **Check with Grok** | New objective | Reviews a draft for key results that are really tasks, business-as-usual goals, safe targets and missing counter-measures, and suggests rewrites. | [`reviewOkr`](src/lib/grok.ts) |
| **Strategy review** | Strategy check | Reads the written strategy and asks whether it holds together: does the policy deal with the diagnosis, do the actions follow the policy, is any of it fluff. A second opinion beside the rule checks; not saved. | [`reviewStrategy`](src/lib/grok.ts) |
| **Pre-mortem reasons** | Pre-mortem | Imagines the objective has failed and suggests reasons the team hasn't written yet, across people, customers, dependencies and assumptions. You keep only the ones that fit. | [`suggestPremortemReasons`](src/lib/grok.ts) |
| **Suggest assumptions** | New assumption | Reads the strategy and suggests up to six things that would have to be true for it to work, each with why it matters and a cheap test. You add them to the register one at a time. | [`suggestAssumptions`](src/lib/grok.ts) |
| **Challenge a decision** | Proposed decision | Plays devil's advocate on a proposal before it is decided: options not weighed, untested assumptions, ways it could go wrong, whether it is really easy to reverse. Not saved. | [`challengeDecision`](src/lib/grok.ts) |
| **KPI brief** | KPIs page | Reads every KPI's readings, target and notes and says what needs attention, what is going well and what to discuss. Saved for the whole workspace. | [`writeKpiBrief`](src/lib/grok.ts), [`kpi-brief.ts`](src/lib/kpi-brief.ts) |
| **Agenda notes** | Weekly meeting, per team | Reads the meeting's scoreboard, the items that need attention, the open issues and last week's completion, then writes a short read of where the team stands and 2–3 questions to discuss. Saved on that week's meeting. | [`writeMeetingBrief`](src/lib/grok.ts), [`meeting.ts`](src/lib/meeting.ts) |
| **Check-in brief** | Dashboard, per team | Compares each objective's progress with how far through the quarter it is, reads confidence trends and check-in notes, and marks each one on track, at risk or off track. | [`writeCheckinBrief`](src/lib/grok.ts), [`checkin-brief.ts`](src/lib/checkin-brief.ts) |

How the briefs stay honest:

- The app works out every status and trend itself and hands them to Grok, which is told to repeat them, not recalculate them. Grok writes the words; the numbers come from the database.
- For check-ins, the app sets each objective's status itself, from its pace (progress against where it should be by now, with stretch goals judged against 70%), its confidence trend and how recent the check-ins are. It also says in words which way each key result should move, so a falling number on a lower-is-better result reads as good news. Grok's own status is never used.
- For the weekly meeting, Grok gets only facts the app has already worked out (statuses, reasons, what needs attention), never raw check-ins.
- Items are passed as short references (K1, O2). References Grok invents are dropped, and any it leaves in its text are swapped for real names.
- Briefs are stored with a fingerprint of the data they were written from, so the page says when readings or check-ins have changed since.
- Each page says exactly what is sent to xAI, and requests are rate-limited per person or workspace.

The default model is `grok-4.20-0309-non-reasoning` (about two seconds per brief); set `XAI_MODEL` to use another.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/kpi-brief.png" alt="KPI brief: each KPI marked Needs attention, Keep an eye on or Not enough data, with things worth discussing"></td>
    <td width="50%"><img src="docs/screenshots/draft-with-grok.png" alt="Draft with Grok: one sentence turned into an objective and four key results"></td>
  </tr>
  <tr>
    <td>KPI brief</td>
    <td>Draft with Grok</td>
  </tr>
</table>

## Tech stack

TypeScript · Next.js · Drizzle ORM · PostgreSQL (PGlite on a laptop) · Better Auth · Tailwind CSS · shadcn/ui · Docker

## What works today

![The strategy page: purpose, values, long-term goal and the strategy that the year's goals hang from](docs/screenshots/strategy.png)

- Create an account and sign in (email and password).
- **Workspaces:** everyone starts with a personal workspace and can create more. Invite people with a single-use link (valid 7 days, nothing is emailed: you send it). Members share the strategy, goals and KPIs; weekly plans stay personal. Owners and admins manage people and settings; a workspace always keeps at least one owner. Switch workspaces from the Workspace page.
- **Delete your account** from the Workspace page, after typing your password. The page says first what will happen: a workspace no one else is in is deleted with everything in it; in a shared one, the objectives, KPIs and strategy you own pass to another owner, and your check-ins and KPI readings stay without your name. Your weekly plans, name, email address and password are deleted. If you're the only owner of a shared workspace, make someone else an owner first.
- **Teams:** group people into teams inside a workspace, with leads who can manage their team. Every goal and KPI has an owner and belongs to a team or to the whole workspace. Focus limits and the top priority apply per team, so each team gets its own five slots a quarter; the dashboard has a tab for each team.
- **Workload:** the People page shows, for each person, the active objectives they own this quarter, the KPIs they own and their open actions this week, and flags anyone owning more than three active objectives.
- Every objective starts as a **candidate**, scored 1–10 for impact, confidence and effort and ranked by impact × confidence ÷ effort. Only scored candidates can be activated.
- **Focus limits:** five active objectives per quarter and five key results per objective. Going over asks for a reason, which is kept with the objective.
- **Top priority:** pick one objective per quarter. It sits above everything else on the dashboard.
- **What does this replace?** Once a quarter is two weeks in, activating a new objective asks which running one it replaces (that one moves to Not doing) or why it is worth adding on top.
- **Strategy cascade:** purpose and core values → long-term goal → annual goals → quarterly objectives. Each quarterly objective links to the annual goal it supports, and anything active that links to nothing above it is flagged on the dashboard and the Strategy page.
- **Strategy core:** the diagnosis of your challenge, its crux, a guiding policy and coherent actions (after Rumelt); a winning aspiration, where to play, how to win, capabilities and management systems (after Lafley and Martin); and an economic engine and momentum loop (after Collins). Annual goals link to the choice they serve, and choices with no goals behind them are flagged.
- **This week:** a Monday plan of up to five actions, each linked to the key result it moves, ticked off through the week; actions can be moved on to next week (and show how often they were). Key results without a check-in since Monday are listed, and a Friday review records wins and lessons (after Wodtke, *Radical Focus*).
- **Must-hit or stretch:** mark each objective as must-hit (expected to reach 100%) or stretch (about 70% is success), after Google's committed and aspirational OKRs.
- **Confidence trends:** each key result shows a sparkline of its recent confidence scores. A drop of two or more points, or a score of 4 or below, raises an alert on the key result, its objective and the dashboard.
- **Close and review:** at the end of a quarter or year, grade each objective from 0 to 1 (suggested from measured progress), say what happened, why, and what to do differently, then close it. The review page sums up the period (average grade, must-hits fully met, stretch average) and plays back every over-limit reason, "added on top" reason and Not doing decision from the period.
- **Draft checks:** while you write a candidate, quick rule checks flag key results that read like tasks, numbers in the objective, yes/no key results, repeats and too few key results. **Check with Grok** gives a deeper second opinion (business-as-usual goals, sandbagged targets, missing counter-measures).
- **KPIs:** the few numbers that say whether the business is healthy, each with a unit, a target, an optional threshold, whether higher or lower is better, and a weekly, monthly or quarterly reading rhythm. Each shows On target, Watch or Off target (always with an icon and words), its trend, a chart of its readings with the target marked, and whether a reading is due. A KPI can track a part of the strategy or the economic engine, objectives can be linked to the KPI they move, and the dashboard lists any KPI off target, flagging the ones no objective is working on (after Kaplan and Norton's Balanced Scorecard).
- **Not doing:** a list of what you have chosen not to do, each with its reason. Anything on it can be reconsidered as a candidate.
- Add measurable key results with a start, target and unit. Targets can go up or down.
- Check in on a key result with the new value, a confidence score from 1 to 10 and a note.
- Progress is calculated for every key result and objective.
- **One-page strategy:** the whole plan on one page, read from the top down: why you exist, where you are heading and what you stand for; the challenge, your approach and your choices; this year's goals, this quarter's objectives by team (with progress and confidence warnings) and the KPIs that tell you it is working; then what you have chosen not to do. It fills itself from everything else, prints on one A4 landscape sheet (or saves as PDF), and downloads as a CSV for spreadsheets. The idea of a strategy on a single page is an old one (Verne Harnish, the OGSM tradition); this layout is our own.
- **KPI brief:** on the KPIs page, Grok writes a short read on every KPI's trend for your review: what needs attention, what is going well and up to three things worth discussing. The brief is saved and shared with the workspace, each KPI's page shows its own line from it, and both say when readings have changed since it was written.
- **Check-in brief:** on the dashboard, Grok reads the quarter's check-ins for the team you are looking at and explains how each objective is going. The app marks each one On track, At risk, Off track or Not enough check-ins from its pace (10 points behind is at risk, 25 is off track), its confidence (low or falling) and whether check-ins have stopped for two weeks; Grok adds the why, with up to three things to discuss at the check-in meeting. Each team has its own saved brief; each objective's page shows its own line, and both say when check-ins have changed since.
- **Strategy check:** a page of quick checks for the usual signs of a weak strategy, grouped as: faces the challenge (a diagnosis with some depth, and a crux), is more than a list of goals (a guiding policy, coherent actions, where to play and how to win), says it plainly (buzzwords), has goals that can be done (not too many, key results, everything tied to the strategy), builds what comes next (a horizon mix with room beyond Core), makes trade-offs (something on Not doing) and knows its risks. Each failed check links to the fix. **Review with Grok** adds a second opinion on whether the parts hold together. After Rumelt's signs of bad strategy, Porter on trade-offs and Klein's pre-mortem.
- **Pre-mortems:** from any objective, imagine it is the end of the period and the objective has failed, then write down why, one reason per line (Grok can suggest more). Each reason becomes a risk on the objective; score them all on one page, give each an owner and note what changes in the plan.
- **Risks:** a list of what could stop your goals, scored by likelihood and impact (1–5 each, with the score kept next to the level), with an owner, a response (reduce, avoid, share or accept), a plan and a date to look again. The Risks page has a heat map; the dashboard lists high risks and overdue reviews; risks can be closed or marked as happened.
- **Decision log:** record a decision as a numbered proposal (D-001, D-002 …) with its context, the options weighed, what was chosen and why, the consequences, the expected result with a confidence score, and any disagreement. Mark it easy or hard to reverse: a hard-to-reverse one can't be decided until it has at least two options, an expected result and a date to look back. Once decided it is locked; to change course, replace it with a new decision and the old one is marked as replaced. When the date comes, look back and judge the call and the result separately; the Decisions page counts good calls with bad results apart from real mistakes. **Challenge with Grok** gives a devil's-advocate read on a proposal. Decisions link to objectives, and the dashboard shows proposals waiting and look-backs due. After Nygard's decision records, Amazon's reversible and irreversible decisions, and the decision journal.
- **Weekly team meeting:** each team gets a meeting page with an agenda built from its own data, in order: last week's commitments (done or not, and what moved on), the scoreboard (this quarter's objectives with the app's status, and KPIs off target or on watch), what needs attention (key results with no check-in since Monday, low or falling confidence, high risks and anything off track, each with one-click "Add to issues"), the ranked issues list, and quick-add commitments for each person this week. "Start meeting" records it; notes, who came and the issues solved in it show in a short history. Issues have their own page with open and solved tabs: rank them, give them an owner and link them to an objective, key result, KPI or risk, and close each one with a note of what was decided. **Draft the agenda notes with Grok** gives a short read and questions to discuss. After the weekly accountability session in McChesney, Covey and Huling's execution model and Lencioni's tactical meeting.
- **Assumptions:** the register of what would have to be true for the strategy to work. Each assumption sits behind a strategic choice, an objective or the strategy as a whole, with why it matters, an owner, how it will be tested, what the evidence says so far (untested, holding up, shaky or disproved) and a date to look again. An optional **tripwire** watches a KPI: if its latest reading goes above or below a value you set in advance, the assumption shows as **Tripped** on the Assumptions page, the dashboard and the KPI's page. Settle each one as confirmed, disproved or retired with a note on what showed it. The Strategy page counts the assumptions behind each choice. **Suggest assumptions with Grok** reads the strategy and proposes up to six. After Lafley and Martin's "what would have to be true" and McGrath and MacMillan's discovery-driven planning.
- **Horizons:** tag each goal Core (defend and extend today's business), Emerging (build the next one) or Options (explore future bets). The Horizons page compares this year's goals and this quarter's objectives with a target mix, by count and weighted by progress, says in plain words where the mix leans, and counts untagged goals apart. The target starts at 70/20/10, a common rule of thumb rather than a law, and each workspace can set its own. The strategy check warns when nothing is tagged beyond Core or a horizon is more than 20 points off target, and the one-page strategy shows each goal's horizon. After Baghai, Coley and White's Three Horizons (*The Alchemy of Growth*, 1999), read with Steve Blank's point that the horizons are about the kind of innovation as much as time.
- **Strategy history:** save a dated, read-only version of the strategy from the Strategy page whenever it matters (after a planning day, before a big change). A version holds the purpose, values and long-term goal, the diagnosis, guiding policy and every choice, the horizon mix, the not-doing list, and this year's and this quarter's goals with their key results, targets and owners. One is saved automatically when the last objective of a period is closed. **Compare** any two versions, or a version with today, to see in plain words what was added, removed or changed: a rewritten diagnosis, a choice dropped, a target raised, an objective re-owned or closed. **Plan against actual** takes a closed period and sets what the plan promised (each objective, each key result's target) next to the final grades, where each key result ended and what the closing review said, marking each objective Delivered, Made progress, Missed, Dropped or Added later, always with an icon and words. Key results are judged against the target that was promised, even if it was moved later. Versions are stored as versioned JSON so old ones still open after the app changes.
- **Draft with Grok:** describe a goal in plain words and Grok drafts the objective and 2–4 key results for you to edit before saving.
- **Key result forecasts:** each key result with at least three check-ins shows its chance of hitting the target by the end of the period, a projected end value and a likely range, with a small chart of the check-ins, the projected line, the range and the target, and the same in words beside it ("At this pace it reaches about 228 of 300 by 31 Dec; less than a 1 in 20 chance (1%) of hitting the target"). For a stretch goal it also gives the chance of reaching the 70% mark that counts as success. The dashboard shows each objective's least likely key result, the weekly meeting's "Needs attention" flags any key result with less than a 30% chance of success, and the check-in brief passes the forecasts to Grok as the app's own figures. How it is worked out: fit a straight line through the check-ins, with each check-in counting half as much for every two weeks it is older than the latest; carry that weekly pace forward from the latest check-in to the end of the period (the projection); then play the rest of the period forward 2,000 times, each week moving by the pace plus a week-to-week wobble picked at random from the key result's own history (recent ones more often). The likely range is the middle 80% of where those runs end, and the chance is the share that end on the right side of the target. The random numbers come from a fixed seed, so the same check-ins always give the same forecast. With fewer than three check-ins it says so instead of guessing, and while time is left it never shows a chance as certain (it stays between 1% and 99%). The method only knows the trend so far: a planned launch or a known break will not show up until the check-ins do.

## Getting started

You need [Node.js](https://nodejs.org) 24 or newer. No database server is needed: with `DATABASE_URL` left empty the app runs [PGlite](https://pglite.dev), PostgreSQL built into the app, and keeps its data in `./data/pglite`.

```bash
git clone https://github.com/brianpinnock/okrstrategy.git
cd okrstrategy
npm install
npm run setup   # creates .env.local
npm run dev     # sets up the database on first start
```

Then open http://localhost:3000 and create an account.

To look around with realistic data, load the demo business (a fictional bike-repair company with a strategy, two teams, a quarter of check-ins and KPIs). Stop `npm run dev` first, then:

```bash
npm run db:seed-demo -- you@example.com   # the address you signed up with
npm run dev
```

To use your own PostgreSQL server instead, set `DATABASE_URL=postgres://user:password@host:5432/okrstrategy` in `.env.local`. The app applies any new migrations every time it starts.

### Upgrading from an earlier version (SQLite)

Versions before 0.2 kept data in a SQLite file. To bring it across, stop the app and run:

```bash
npm run db:import-sqlite -- data/okrstrategy.db
```

It copies every table into the database `DATABASE_URL` points at (or the built-in one), which must be empty. The SQLite file is left as it was.

## Running with Docker

The repository includes a `Dockerfile` and a `compose.yaml` that run the app with PostgreSQL 17.

```bash
cp docker.env.example .env   # then fill in POSTGRES_PASSWORD and BETTER_AUTH_SECRET
docker compose up -d
```

Open http://localhost:3000 (or the `PORT` you set). Data lives in the `db-data` volume; back it up with `docker compose exec db pg_dump -U okrstrategy okrstrategy > backup.sql`. To upgrade, pull the new code and run `docker compose up -d --build`; migrations run when the app starts. Put it behind a reverse proxy with HTTPS before others use it, and set `BETTER_AUTH_URL` to the address people use.

To run the image on its own with the built-in database, mount a volume for its data:

```bash
docker build -t okrstrategy .
docker run -d -p 3000:3000 -v okrstrategy-data:/app/data \
  -e BETTER_AUTH_SECRET="$(openssl rand -base64 32)" -e BETTER_AUTH_URL=http://localhost:3000 okrstrategy
```

`/api/health` answers 200 when the app can reach its database.

### Turning on Grok (optional)

1. Create an API key at [console.x.ai](https://console.x.ai).
2. Add it to `.env.local` as `XAI_API_KEY=your-key`.
3. Restart `npm run dev`. "Draft with Grok" appears on the New objective page, and "Write a brief" on the KPIs page and the dashboard.

Drafts send only the goal you type and the quarter to xAI. Each person can request 10 drafts and 10 checks an hour. The KPI brief sends KPI names, targets, readings, reading notes and the titles of linked objectives; each workspace can request 6 briefs an hour. The check-in brief sends objective and key result titles, values, confidence scores, check-in notes and owners' names; each workspace can request 10 an hour. The strategy review sends the strategy text, choices and the titles of this year's goals and this quarter's objectives; each workspace can request 6 an hour. Pre-mortem suggestions send the objective, its key results and the reasons already written; each person can request 10 an hour. A decision challenge sends that decision's text and the title of its objective; each person can request 10 an hour. Assumption suggestions send the same strategy text as the strategy review, plus the assumptions already on the register; each person can request 10 an hour. Agenda notes send the team's name, its objective and KPI names with their statuses and reasons, the titles of what needs attention, open issue titles and last week's completion count; each workspace can request 10 an hour. Set `XAI_MODEL` to use a different Grok model.

Before running it anywhere other than your own machine, set `BETTER_AUTH_SECRET` in `.env.local` to a long random value (`openssl rand -base64 32`).

## Hosting on Cloudflare Workers

The app can run on [Cloudflare Workers](https://developers.cloudflare.com/workers/) through the [OpenNext adapter](https://opennext.js.org/cloudflare), with its data in a hosted PostgreSQL database such as [Neon](https://neon.com). The built-in database (PGlite) is not available on Workers.

Two differences from the other ways of running it:

- **Pages are rendered on every request.** Workers can't yet run Next.js Cache Components, so the Workers build turns them off (`WORKERS_BUILD=1`). The app doesn't rely on them, so everything works the same, just without pre-rendered page shells.
- **Migrations run before each deploy,** not when the app starts, because Workers can't read the `drizzle` folder.
- **The Worker runs next to the database.** The deploy workflow sets the Worker's [placement](https://developers.cloudflare.com/workers/configuration/placement/) to the host in `DATABASE_URL`, so the several queries behind each page make short trips instead of crossing the world. If you deploy by hand, add `"placement": { "mode": "targeted", "host": "<database host>:5432" }` to `wrangler.jsonc`.

**Cost.** The free Workers plan allows 100,000 requests a day, but only 10 ms of CPU time per request, which busy pages may exceed; the paid plan (US$5 a month) lifts that. The app is about 2.4 MB compressed, under the free plan's 3 MB limit. Neon's free plan includes 1 GB of storage.

**Set-up** (once):

1. Create a PostgreSQL database (for example a free Neon project) and copy its connection string.
2. In Cloudflare, create an API token with **Account > Workers Scripts > Edit**, limited to your account.
3. In the GitHub repository, under Settings > Secrets and variables > Actions, add these secrets:
   - `CLOUDFLARE_API_TOKEN`
   - `CLOUDFLARE_ACCOUNT_ID`
   - `DATABASE_URL`: the connection string
   - `BETTER_AUTH_SECRET`: `openssl rand -base64 32`
   - `XAI_API_KEY` (optional, for the Grok features)
4. Add a variable `BETTER_AUTH_URL` with the address the app will have, for example `https://okrstrategy.<your-subdomain>.workers.dev`.
5. Run the **Deploy to Cloudflare Workers** workflow, or push to `main`. It migrates the database, builds, deploys, and checks `/api/health`.

The workflow skips itself until those secrets and the variable are set.

**Faster database connections with Hyperdrive (optional).** Without it, every request opens a new connection to the database, which takes about a second before the first query. [Hyperdrive](https://developers.cloudflare.com/hyperdrive/) keeps connections open so requests can reuse them. It is included in the Workers plans. To turn it on:

1. In the Cloudflare dashboard, go to **Storage & databases > Hyperdrive** and choose **Create configuration**.
2. Paste the same connection string as `DATABASE_URL`. With Neon, use the direct one, not the `-pooler` address.
3. **Turn caching off.** Hyperdrive caches query results by default, which would show pages from before your latest change.
4. Copy the configuration's ID and add it in GitHub as a variable named `HYPERDRIVE_ID`, next to `BETTER_AUTH_URL`.
5. Run the **Deploy to Cloudflare Workers** workflow. To stop using Hyperdrive, delete the variable and deploy again.

Migrations still connect with `DATABASE_URL` directly.

To try the Workers build on your own machine, copy `.dev.vars.example` to `.dev.vars`, point `DATABASE_URL` at a PostgreSQL server, and run `npm run cf:preview` (it serves on port 8787).

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app in development mode |
| `npm test` | Run the unit tests |
| `npm run lint` | Check code style |
| `npm run typecheck` | Check types |
| `npm run db:generate` | Create a migration after changing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations (the app also does this when it starts; stop it first when using the built-in database) |
| `npm run db:seed-demo -- <email>` | Fill that person's empty workspace with the demo business |
| `npm run db:import-sqlite -- <file>` | Copy data from a SQLite database used by versions before 0.2 |
| `npm run cf:build` | Build the app for Cloudflare Workers |
| `npm run cf:preview` | Build for Workers and run it locally with Wrangler |

## Roadmap

- [x] Objectives, key results and check-ins
- [x] Focus: limits, top priority, scored candidates, Not doing and the swap check
- [x] Strategy cascade: purpose, values, long-term goal, annual goals and quarterly objectives
- [x] Strategy core: diagnosis, guiding policy, strategic choices, economic engine and momentum loop
- [x] Weekly actions: a Monday plan and Friday wins
- [x] Workload view across people
- [x] KPIs with targets, thresholds and trend charts (owners come with teams)
- [x] Workspaces, teams, owners and per-team focus limits
- [x] Draft OKRs from a goal with Grok
- [x] Check draft OKRs, with rules and with Grok
- [x] Summarise KPI trends with Grok
- [x] Summarise key result check-ins with Grok
- [x] PostgreSQL and a Docker image for self-hosting
- [x] One-page strategy, printable and exportable
- [x] Strategy check, pre-mortems and a risk list
- [x] Decision log
- [x] Assumptions register with KPI tripwires
- [x] Horizon tags and a target mix
- [x] Weekly team meeting and issues list
- [x] Strategy history: saved versions, compare and plan against actual
- [x] Key result forecasts: chance of hitting the target from the check-in trend

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## Licence

[Apache License 2.0](LICENSE)
