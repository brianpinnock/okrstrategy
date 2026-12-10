# OKRStrategy

**Open-source OKR and KPI platform for teams that want strategy and execution in one place.**

> Status: early development. Not ready for production use yet.

## What it will do

- **OKRs** – set company, team and personal objectives with measurable key results, and see how they align.
- **KPIs** – track the numbers that run the business, with targets, owners and trends.
- **Check-ins** – weekly progress updates and confidence scores, so nothing drifts until the end of the quarter.
- **AI assist** – draft OKRs from a goal and summarise KPI trends (powered by Grok).
- **Self-host or cloud** – run it on a laptop with SQLite, or on a server with PostgreSQL and Docker.

## Tech stack

TypeScript · Next.js · Drizzle ORM · SQLite / PostgreSQL · Better Auth · Tailwind CSS · shadcn/ui · Docker

## What works today

- Create an account and sign in (email and password).
- Create objectives for a quarter.
- Add measurable key results with a start, target and unit. Targets can go up or down.
- Check in on a key result with the new value, a confidence score from 1 to 10 and a note.
- Progress is calculated for every key result and objective.
- **Draft with Grok:** describe a goal in plain words and Grok drafts the objective and 2–4 key results for you to edit before saving.

## Getting started

You need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/brianpinnock/okrstrategy.git
cd okrstrategy
npm install
npm run setup   # creates .env.local and the local database
npm run dev
```

Then open http://localhost:3000 and create an account.

### Turning on Draft with Grok (optional)

1. Create an API key at [console.x.ai](https://console.x.ai).
2. Add it to `.env.local` as `XAI_API_KEY=your-key`.
3. Restart `npm run dev`. A "Draft with Grok" box appears on the New objective page.

Only the goal you type and the quarter are sent to xAI. Each person can request 10 drafts an hour. Set `XAI_MODEL` to use a different Grok model.

Before running it anywhere other than your own machine, set `BETTER_AUTH_SECRET` in `.env.local` to a long random value (`openssl rand -base64 32`).

## Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the app in development mode |
| `npm test` | Run the unit tests |
| `npm run lint` | Check code style |
| `npm run typecheck` | Check types |
| `npm run db:generate` | Create a migration after changing `src/db/schema.ts` |
| `npm run db:migrate` | Apply migrations to the database |

## Roadmap

- [x] Objectives, key results and check-ins
- [ ] KPIs with targets, owners and trend charts
- [ ] Teams, shared objectives and alignment
- [x] Draft OKRs from a goal with Grok
- [ ] Summarise KPI trends and check-ins with Grok
- [ ] PostgreSQL support and a Docker image for self-hosting

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please report vulnerabilities privately. See [SECURITY.md](SECURITY.md).

## Licence

[Apache License 2.0](LICENSE)
