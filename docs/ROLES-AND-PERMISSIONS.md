# Roles and permissions

Generated from `backend/app/core/permissions.py` by `scripts/export_permissions.py`.
Do not edit by hand: a test fails if this file differs from the code.

## Roles

| Role | Level | Stakeholder | Can | Never sees | State |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Visitor (not signed in) | none | Existing | Uses the app on their own phone; can read the vet directory. | Anything stored on the server for a household. | Built |
| owner | Household | Book: primary user | Everything for their own household; the only one who approves. | Other households. | Built |
| member | Household | Book: woman caring for animals daily, family | Records, logs and cases for the household. | Approvals and member changes. | Built |
| paravet | Household | Book: assisted user and sync bridge | The households that granted assisted entry. | Any household without the grant; the grant can be withdrawn at any time. | Built (the paravet batch view is not) |
| janai_helper | Platform | Book: JanAI Cafe, assisted path | Document and onboarding help for an owner, by grant. | Anything without a grant. | Reserved |
| vet | Platform | Book: receives escalations, keeps diagnosis and treatment | Cases sent to them; the only role that records diagnosis and treatment. | Cases not sent to them. | Built: request, verification, inbox, notes |
| cooperative_staff | Platform, scoped to a cooperative | Book: dashboard user | Counts and the outbreak map. | Individual households. | Built: scoped to households that chose the cooperative |
| insurer | Platform | Book: possible paying customer | Claims a family chose to share. | Anything not shared. | Can request a role; no insurer views yet |
| supplier | Platform | Book: feed and medicine suppliers, later phase | Their own offers and view counts. | Any household or animal data. | Can request a role; offers in Phase 4 |
| driver | Platform | Added by the project team | Transport offers nearby and their own trips. | Household details until a trip is accepted. | Can request a role; transport in Phase 3 |
| operator | Platform | Existing | Verifies roles, records vet outcomes, runs maintenance. | Nothing is hidden by design, so every change is logged. | Built |
| knowledge_admin | Platform | Existing | Adds and reviews knowledge sources. | Household data. | Built |

Household roles live in `household_members`. Platform roles live in `user_roles`. One person may hold several.

## What each route needs

Every API route must be listed here; an unlisted route is refused and a test fails.

| Permission | Who | What it allows | Routes | Note |
| :--- | :--- | :--- | :--- | :--- |
| `health.read` | Anyone | See that the service is up | `GET /health`<br>`GET /health/db` |  |
| `directory.read` | Anyone | Search the vet and paravet directory | `GET /api/v1/sync/vets`<br>`GET /api/v1/vets/nearby` | Directory entries only; no household data. |
| `auth.sign_in` | Anyone | Ask for a sign-in code and sign in | `POST /api/v1/auth/login`<br>`POST /api/v1/auth/otp/request`<br>`POST /api/v1/auth/otp/verify`<br>`POST /api/v1/auth/register` | Codes are limited per address. |
| `account.manage` | Any signed-in user | See and change your own profile and households | `GET /api/v1/auth/households`<br>`GET /api/v1/auth/me`<br>`POST /api/v1/auth/households`<br>`POST /api/v1/auth/profile` |  |
| `household.read` | Any signed-in user | Download a household's records | `GET /api/v1/sync/households/{household_id}/records` | A paravet only while the owner's assisted-entry consent is on. |
| `household.consents.read` | Any signed-in user | See a household's consents | `GET /api/v1/households/{household_id}/consents` |  |
| `household.consents.change` | Any signed-in user | Change a household's consents | `PUT /api/v1/households/{household_id}/consents/{purpose}` | ADR-019: the owner decides. |
| `household.members` | Any signed-in user | See, add and remove household members | `DELETE /api/v1/households/{household_id}/members/{member_user_id}`<br>`GET /api/v1/households/{household_id}/members`<br>`POST /api/v1/households/{household_id}/members` |  |
| `animal.history` | Any signed-in user | See an animal's change history | `GET /api/v1/animals/{animal_id}/history` |  |
| `photos.manage` | Any signed-in user | Upload, list, view and delete animal photos | `DELETE /api/v1/photos/{photo_id}`<br>`GET /api/v1/photos`<br>`GET /api/v1/photos/{photo_id}`<br>`PUT /api/v1/photos/{photo_id}` |  |
| `records.sync` | Any signed-in user (open without sign-in only in development) | Send saved changes from the phone | `POST /api/v1/sync/batch` | Without sign-in only in development; the household is checked per record. |
| `cases.read` | Any signed-in user (open without sign-in only in development) | See a case timeline and summary | `GET /api/v1/cases/{case_id}/summary`<br>`GET /api/v1/cases/{case_id}/timeline` |  |
| `agent.run` | Any signed-in user (open without sign-in only in development) | Ask for help on a case and follow it | `GET /api/v1/agent/runs/{run_id}`<br>`GET /api/v1/agent/runs/{run_id}/contact-attempts`<br>`POST /api/v1/agent/runs`<br>`POST /api/v1/agent/runs/{run_id}/execute` |  |
| `agent.approve` | Any signed-in user (open without sign-in only in development) | Approve or refuse a help request | `POST /api/v1/agent/runs/{run_id}/approval` | ADR-019: only the household owner approves. |
| `approvals.read` | Any signed-in user (open without sign-in only in development) | See what is waiting for approval | `GET /api/v1/agent/approvals/pending`<br>`GET /api/v1/agent/runs/{run_id}/approvals`<br>`GET /api/v1/claims/{claim_id}/approvals` |  |
| `claims.manage` | Any signed-in user (open without sign-in only in development) | Start, edit and export a claim draft | `GET /api/v1/claims/{claim_id}`<br>`GET /api/v1/claims/{claim_id}/documents`<br>`GET /api/v1/claims/{claim_id}/export`<br>`PATCH /api/v1/claims/{claim_id}`<br>`POST /api/v1/claims`<br>`POST /api/v1/claims/{claim_id}/submit-simulated`<br>`PUT /api/v1/claims/{claim_id}/documents/{key}` |  |
| `claims.approve` | Any signed-in user (open without sign-in only in development) | Approve or refuse a claim draft | `POST /api/v1/claims/{claim_id}/approval` |  |
| `knowledge.ask` | Any signed-in user (open without sign-in only in development) | Ask the guideline assistant a question | `POST /api/v1/rag/answer` |  |
| `roles.forms` | Any signed-in user | See what each role asks for when requested | `GET /api/v1/roles/forms` |  |
| `roles.mine` | Any signed-in user | See your own roles and requests | `GET /api/v1/roles/mine` |  |
| `roles.request` | Any signed-in user | Ask for a role (it gives no access until verified) | `POST /api/v1/roles/requests` |  |
| `roles.review` | Platform role `operator` | See role requests, decide them, read the history | `GET /api/v1/roles/audit`<br>`GET /api/v1/roles/requests`<br>`POST /api/v1/roles/{role_id}/decision` |  |
| `cooperatives.list` | Any signed-in user | See cooperative names | `GET /api/v1/cooperatives` |  |
| `cooperatives.manage` | Platform role `operator` | Create a cooperative | `POST /api/v1/cooperatives` |  |
| `household.cooperative` | Any signed-in user | Choose the cooperative a household shares with | `PUT /api/v1/households/{household_id}/cooperative` |  |
| `vet.inbox` | Platform role `vet` | See cases sent to you | `GET /api/v1/vet/inbox`<br>`POST /api/v1/vet/requests/{run_id}/answer` |  |
| `insurer.claims` | Platform role `insurer` | See claims families sent (no names) | `GET /api/v1/insurer/claims` |  |
| `vet.notes.write` | Platform role `vet` | Record a diagnosis or treatment on your case | `POST /api/v1/cases/{case_id}/vet-notes` | The only place a diagnosis or treatment can appear. |
| `vet.notes.read` | Any signed-in user | Read a case's vet notes | `GET /api/v1/cases/{case_id}/vet-notes` | Also the vet the case was sent to. |
| `transport.request` | Any signed-in user | Ask for a vehicle; see and cancel requests | `GET /api/v1/households/{household_id}/transport-requests`<br>`GET /api/v1/transport-requests/{request_id}`<br>`GET /api/v1/transport-requests/{request_id}/call-list`<br>`POST /api/v1/households/{household_id}/transport-requests`<br>`POST /api/v1/transport-requests/{request_id}/cancel`<br>`POST /api/v1/transport-requests/{request_id}/widen` | Nothing goes to a driver until the owner approves. |
| `transport.approve` | Any signed-in user | Approve or refuse sharing the pickup place | `POST /api/v1/transport-requests/{request_id}/decision` | ADR-019: only the household owner approves. |
| `driver.profile` | Platform role `driver` | Set availability and a coarse home base | `GET /api/v1/driver/profile`<br>`PUT /api/v1/driver/profile` | A place is stored only with the driver's consent and is rounded. |
| `driver.offers` | Platform role `driver` | See, accept or decline offers and update a trip | `GET /api/v1/driver/offers`<br>`POST /api/v1/driver/offers/{offer_id}/accept`<br>`POST /api/v1/driver/offers/{offer_id}/decline`<br>`POST /api/v1/driver/trips/{request_id}/status` | Before accepting, a driver sees only a distance and an animal count. |
| `offers.list` | Anyone | See approved supplier offers in one district | `GET /api/v1/offers`<br>`GET /api/v1/offers/districts` | Takes a district only: no animal, case or household can change what is shown. |
| `offers.contact` | Any signed-in user | Ask a supplier to get in touch; see the household's asks | `GET /api/v1/households/{household_id}/supplier-contacts`<br>`POST /api/v1/offers/{offer_id}/contact-requests` | The supplier learns a name and phone only after the owner approves. |
| `offers.contact.approve` | Any signed-in user | Approve sharing a name and phone with a supplier | `POST /api/v1/supplier-contacts/{contact_id}/decision` | ADR-019: only the household owner approves. |
| `supplier.offers` | Platform role `supplier` | Propose and withdraw offers; see approved contacts | `GET /api/v1/supplier/contacts`<br>`GET /api/v1/supplier/offers`<br>`POST /api/v1/supplier/offers`<br>`POST /api/v1/supplier/offers/{offer_id}/withdraw` |  |
| `offers.review` | Platform role `operator` | Approve or reject proposed supplier offers | `GET /api/v1/offers/review`<br>`POST /api/v1/offers/{offer_id}/decision` |  |
| `operator.maintenance` | Platform role `operator` | Record vet outcomes and run maintenance | `POST /api/v1/agent/maintenance/expire-vet-attempts`<br>`POST /api/v1/agent/runs/{run_id}/external-response`<br>`POST /api/v1/agent/runs/{run_id}/outcome` | What these routes record must not come from a household. |
| `knowledge.manage` | Platform role `knowledge_admin` | Add, review and verify knowledge sources | `GET /api/v1/knowledge/sources`<br>`POST /api/v1/knowledge/sources`<br>`POST /api/v1/knowledge/sources/{source_id}/document`<br>`POST /api/v1/knowledge/sources/{source_id}/review` |  |
| `admin.view` | Platform role `admin` | See everything in the app (read only) | `GET /api/v1/admin/overview` | Given only from the server. Never passwords, tokens or codes. |
| `admin.manage` | Platform role `admin` | Reset passwords, sign people out, manage roles | `GET /api/v1/admin/users/{user_id}`<br>`POST /api/v1/admin/roles/{role_id}/restore`<br>`POST /api/v1/admin/roles/{role_id}/suspend`<br>`POST /api/v1/admin/shops/{offer_id}/hide`<br>`POST /api/v1/admin/users/{user_id}/password`<br>`POST /api/v1/admin/users/{user_id}/sign-out` | Never on yourself or another admin. Every action is recorded. |
| `coop.view` | Platform role `cooperative_staff` | See cooperative counts and the outbreak map | `GET /api/v1/coop/outbreak`<br>`GET /api/v1/coop/summary` | Counts only; groups under five are hidden. |

## Inside a household

These are checked by the route, because they depend on which household is asked about.
A paravet counts only while the owner has granted assisted entry.

| Permission | owner | member | paravet |
| :--- | :---: | :---: | :---: |
| `household.read` | yes | yes | yes |
| `household.consents.read` | yes | yes | yes |
| `household.consents.change` | yes | no | no |
| `household.members` | yes | no | no |
| `animal.history` | yes | yes | yes |
| `photos.manage` | yes | yes | yes |
| `cases.read` | yes | yes | yes |
| `agent.run` | yes | yes | yes |
| `agent.approve` | yes | no | no |
| `approvals.read` | yes | yes | yes |
| `claims.manage` | yes | yes | yes |
| `claims.approve` | yes | no | no |
| `household.cooperative` | yes | no | no |
| `vet.notes.read` | yes | yes | yes |
| `transport.request` | yes | yes | yes |
| `transport.approve` | yes | no | no |
| `offers.contact` | yes | yes | yes |
| `offers.contact.approve` | yes | no | no |

## How platform roles are given

- **Settings (existing):** a phone in `OPERATOR_PHONES`, `KNOWLEDGE_ADMIN_PHONES` or `COOP_ADMIN_PHONES` holds that role. Signing in writes a matching row, so the history is in the database.
- **Asking:** anyone can ask for a role except `operator` and `knowledge_admin`. The request is pending and gives no access until an operator approves it.
- **Suspending** a role beats the settings list; **revoking** deletes the row.
- **Nobody holds the role yet:** the routes are open in development and refused when sign-in is required.
- Every request, grant, approval, rejection, suspension and revoke is written to `role_audit`, which survives a user being deleted. Denied calls are written to the server log, not the table, so a flood of bad calls cannot fill the database.

## Not built yet

- Insurer views, and the paravet batch view across households.
- A way for an operator to check a real vet, driver or shop licence; today the operator decides from what the person typed.
- Transport (Phase 3) and supplier offers (Phase 4).
