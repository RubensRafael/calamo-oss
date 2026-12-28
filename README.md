# Calamo

A no-code backend builder. Define your data, compose actions, and expose them
as REST routes or MCP tools.

> This is a personal project. The hosted version at
> [calamo.dev](https://calamo.dev) is for testing only: payments are in test
> mode and data may be deleted at any time.

## How it works

- **Objects** are Postgres tables with typed fields.
- **Actions** are workflows built from commands. Every new object gets list,
  get, create, update and delete actions.
- **Routes and MCP tools** let your apps and AI assistants call those actions.

## Stack

TypeScript monorepo with NestJS, Next.js, Prisma and Postgres.

- `apps/hawk`: API server
- `apps/macaw`: dashboard
- `apps/condor`: support inbox for admins
- `packages/database` and `packages/shared`: schema and shared code

## Run it locally

You need Node 24 and Docker.

```bash
npm install
cp apps/hawk/.env.example apps/hawk/.env
cp apps/macaw/.env.example apps/macaw/.env
cp packages/database/.env.example packages/database/.env
docker compose up -d
(cd packages/database && npx prisma migrate deploy)
npm run build
npm run dev
```

The dashboard runs at http://localhost:3000 and the API at http://localhost:3001.

The example keys are enough to start the app. AI, email, billing and dedicated
databases need your own OpenAI, Resend, Stripe and Neon keys. To call project
URLs locally, see [SUBDOMAIN-LOCAL-SETUP.md](SUBDOMAIN-LOCAL-SETUP.md).

## License

[AGPL-3.0](LICENSE)

## About this repository

Calamo was developed in a private repository and moved here in December 2026. The earlier commit history was not included, so this repository starts from a single initial commit.

To learn more about the project, watch the [demo on YouTube](https://www.youtube.com/watch?v=6l4rlK88wrg) or read the [post on LinkedIn](https://lnkd.in/p/dZtZZDdx).
