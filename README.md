# URIAGE Skin Barrier Check

AI-assisted, privacy-first skin barrier consultation for URIAGE Dermo Advisors at Guardian stores. A Dermo Advisor runs a 3 to 5 minute consultation on a tablet or phone: explicit consent, age range, six illustrated questions, optional three guided selfies (front, left, right), then an infographic result with annotated photos and a URIAGE routine. The advisor records the outcome; admins see a dashboard and export CSV.

The result is an educational, visual assessment, never a medical diagnosis. Questionnaire-only mode works without camera and without network.

## Quick start (development)

Requirements: Node 24, Docker.

```bash
npm ci
npm run db:dev:up                      # PostgreSQL 18 on 127.0.0.1:5433

# Development environment for this shell (these are local-only values, not production secrets)
export APP_URL=http://localhost:3100
export APP_SECRET=dev-only-secret-change-me-0123456789abcdef
export DATABASE_URL=postgres://skinbarrier_app:devapp@127.0.0.1:5433/skinbarrier
export MIGRATOR_DATABASE_URL=postgres://skinbarrier_migrator:devmigrator@127.0.0.1:5433/skinbarrier

npm run db:migrate
npm run db:seed -- --fixtures          # products, consent draft, settings, 3 fixture stores
npm run admin:create -- --username admin --name "Admin Dev"
npm run dev                            # http://localhost:3100
```

Sign in as the admin, choose a store, and start a consultation. The AI provider is the deterministic mock by default; no external call is made.

## Quality gate

```bash
npm run check              # lint, typecheck, 93 unit tests, npm audit
npm run build
npm run test:integration   # 25 API tests against the production build and a real database
npm run test:e2e           # 16 Playwright tests on tablet and phone viewports
```

## Documentation

| Document | Content |
|---|---|
| `CLAUDE.md` | Project memory and rules for future Claude Code sessions |
| `docs/SPEC.md` | The owner's brief, verbatim |
| `docs/PLAN.md` | Plan, data model, phase task list, risks |
| `docs/REFERENCE_EXTRACT.md` | Business rules extracted from the prototype |
| `docs/DECISIONS.md` | Every decision with its reason |
| `docs/OPEN_ITEMS.md` | Items for the owner, CMP, Brand, and Legal, each with a default |
| `docs/ARCHITECTURE.md` | Components, data flow, scoring and fusion, security, future QR mode |
| `docs/API.md` | Every endpoint with roles and payloads |
| `docs/PRIVACY.md` | Data inventory, consent, retention, erasure, security checklist, Legal flags |
| `docs/DEPLOY.md` | Step by step deployment, reverse proxy, backups, restore, rollback |
| `docs/EVALUATION.md` | How to evaluate the real model and tune thresholds |
| `docs/ASSETS.md` | Provenance of every asset and third-party file |
| `docs/RUNBOOK_DA.md` | One-page guide for Dermo Advisors (Indonesian) |
| `docs/FINAL_REPORT.md` | Final report of Phases 0 to 7 |
