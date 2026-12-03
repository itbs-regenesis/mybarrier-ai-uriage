# URIAGE Skin Barrier Check

AI-Based Skin Barrier Analysis for URIAGE events at Guardian stores (event edition: no login, no store selection). A Dermo Advisor runs a short consultation on a tablet or phone: explicit consent, age range, six illustrated questions, three guided photos (front, left, right), then an infographic result with annotated photos, a summary, and a URIAGE routine. On the outcome page the customer may give a name, phone, and email (all optional, stored as a lead with consent) and receive the analysis as a PDF by email; the advisor records the outcome (Guardian store, DA name, purchase). Admins (one password) see a dashboard and the leads, and export CSV.

The result is an educational, visual assessment, never a medical diagnosis. The app is online only. If the camera or the AI is unavailable, the questionnaire result is still shown; a lost connection stops on a retry screen.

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
export ADMIN_PASSWORD=dev-admin-password

npm run db:migrate                     # after a schema change on an old dev database: npm run db:reset -- --yes
npm run db:seed                        # products, consent draft, settings
npm run dev                            # http://localhost:3100
```

The consultation opens at `/`; the admin pages at `/admin` ask for `ADMIN_PASSWORD`. The AI provider (`AI_PROVIDER`) and the email provider (`EMAIL_PROVIDER`) are deterministic mocks by default; no external call is made.

## Adding the real keys (owner)

- **Gemini**: in `.env` set `GEMINI_API_KEY`, `GEMINI_PAID_TIER_CONFIRMED=true`, `AI_PROVIDER=gemini`; check with one paid call: `npm run ai:smoke -- --image <photo.jpg> --confirm-paid`.
- **Email**: `EMAIL_PROVIDER=resend` with `RESEND_API_KEY` and `EMAIL_FROM`, or `EMAIL_PROVIDER=smtp` with `SMTP_*`; check with `npm run email:test -- --to <address>`.

Details in `docs/DEPLOY.md` sections 8 and 8b.

## Quality gate

```bash
npm run check              # format, lint, typecheck, unit tests, npm audit
npm run build
npm run test:integration   # API tests against the production build and a real database
npm run test:e2e           # Playwright on tablet landscape, tablet portrait, and phone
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
| `docs/FINAL_REPORT.md` | Final report of Phases 0 to 7 and Revision 1 (event edition) |
