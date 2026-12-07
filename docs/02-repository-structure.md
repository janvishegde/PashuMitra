# PashuMitra — Repository Structure (Proposed)

> **Status:** `frontend/` structure **Approved (2026-12-07)**. Other proposed folders (`backend/`, `shared/`, `tests/`) remain pending team review and approval.

## 1. Current Repository State

Inspected on `2026-12-07`:

```text
PashuMitra/
├── .git/              # Git repository (branch: main, 0 commits, origin remote configured)
├── .gitignore         # Excludes pashumitra/, __pycache__/, *.py[cod], .env, .env.*, .DS_Store
├── README.md          # Entrypoint instructions (directs contributors/agents to read log.txt)
├── log.txt            # Master project log
├── pashumitra/        # Python 3.11.15 virtual environment (pip 26.3, setuptools 79.0.1)
└── docs/              # Created during Day 1, Task 2
    └── 02-repository-structure.md
```

No frontend, backend, database, or AI-agent source files exist yet.

---

## 2. Proposed Project Structure

The following structure is proposed to cleanly separate concerns while supporting offline-first PWA capabilities, backend APIs, database persistence, AI agent workflows, and automated testing:

```text
PashuMitra/
├── .gitignore
├── README.md
├── log.txt
├── pashumitra/                    # Local Python 3.11 virtual environment (gitignored)
├── docs/                          # Project documentation (see Section 3)
├── frontend/                      # Frontend application (PWA)
│   ├── public/                    # Static assets, PWA manifest, icons
│   └── src/
│       ├── components/            # Reusable UI components
│       ├── pages/                 # Route views / screens
│       ├── connectivity/          # Network connectivity detection & status hooks
│       ├── offline/               # Offline storage (e.g., IndexedDB wrapper)
│       ├── sync/                  # Offline sync queue & background sync logic
│       ├── services/              # API client & backend communication
│       ├── schemas/               # Client-side validation / shared schema bindings
│       └── sw/                    # Service worker registration & caching strategies
├── backend/                       # Backend application (Python 3.11)
│   ├── app/
│   │   ├── main.py                # Application entrypoint
│   │   ├── core/                  # Config, settings, security, logging
│   │   ├── api/                   # API route handlers & dependencies
│   │   ├── services/              # Business logic & domain services
│   │   ├── models/                # Database ORM/data models
│   │   ├── schemas/               # Request/response & shared data schemas
│   │   ├── db/                    # Database session setup & migration configuration
│   │   │   └── migrations/        # Schema migrations
│   │   └── agents/                # AI agent workflows, approval system, vet coordination
│   ├── pyproject.toml             # (or requirements.txt) Python dependencies & tooling
│   └── .env.example               # Template for required environment variables
├── shared/                        # Cross-stack shared data schemas / contracts (optional)
└── tests/                         # Automated test suites
    ├── unit/                      # Unit tests (backend services, sync logic, agents)
    ├── integration/               # API, database, and workflow integration tests
    └── e2e/                       # End-to-end tests (offline/online sync, PWA flows)
```

---

## 3. Proposed Documentation Structure (`docs/`)

All project documentation will live under `docs/` using numbered markdown files for clear reading order:

| File | Topic | Status |
| :--- | :--- | :--- |
| `docs/01-environment-setup.md` | Python 3.11 setup, virtual environment, local tooling | Planned |
| `docs/02-repository-structure.md` | Repository inspection, folder layout, docs index | **Created (Proposed)** |
| `docs/03-architecture.md` | High-level system architecture & component interactions | Planned |
| `docs/04-pwa-setup.md` | Progressive Web App configuration & service worker | Planned |
| `docs/05-connectivity-detection.md` | Online/offline state detection & UX indicators | Planned |
| `docs/06-shared-data-schemas.md` | Shared data models, contracts, and validation schemas | Planned |
| `docs/07-offline-storage.md` | Client-side local persistence & caching design | Planned |
| `docs/08-sync-queue.md` | Outbox/sync queue, conflict handling, retry policies | Planned |
| `docs/09-agent-workflow.md` | AI agent orchestration and state transitions | Planned |
| `docs/10-approval-system.md` | Human-in-the-loop / safety approval gates | Planned |
| `docs/11-vet-coordination.md` | Veterinary escalation & coordination workflows | Planned |
| `docs/12-testing-and-validation.md` | Testing strategy, offline simulation, CI checks | Planned |
| `docs/13-architecture-decisions.md` | Architecture Decision Records (ADRs) | Planned |

---

## 4. Open Decisions Requiring Team Approval

1. **Approval of Proposed Folder Layout:** Confirm `frontend/`, `backend/`, `shared/`, `tests/`, and `docs/` organization before scaffolding files.
2. **Shared Schemas Location:** Decide whether `shared/` is maintained as a standalone directory or generated from `backend/app/schemas/`.
3. **Frontend Stack & Tooling:** Confirm frontend framework/build tool so `.gitignore` can be updated for `node_modules/`, `dist/`, etc. when initialized.
4. **Initial Git Commit:** Decide when to create the initial commit on `main` (currently 0 commits).
