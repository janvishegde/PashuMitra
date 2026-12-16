# API Documentation (2026-12-14)

Base path `/api/v1`. Request and response schemas: `contracts/openapi.json` (regenerate with `scripts/export_contracts.py`), or `http://localhost:8000/docs` on a running server. This table was generated from the route definitions.

Every route is listed with its permission in [`ROLES-AND-PERMISSIONS.md`](./ROLES-AND-PERMISSIONS.md); a route that is not listed is refused with 403. Every response carries an `X-Request-ID` header that matches the server log line. Downloaded vaccination, breeding and health records include `created_at`. `POST /api/v1/claims` returns the case's existing draft if it has one, with the latest animal and case details.

**Access:** `signed in` = always needs a session token (`Authorization: Bearer`). `if REQUIRE_AUTH` = open when `REQUIRE_AUTH=false` (development default). `admin list` = phone allow-list, open while `REQUIRE_AUTH=false`. `public` = no check. `operator` = a phone in `OPERATOR_PHONES`; open only while `REQUIRE_AUTH=false` and the list is empty. `REQUIRE_AUTH` is forced on unless `APP_ENV` is `development` or `test`.

## health
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/health` | public | Return application liveness status without sensitive config. |
| GET | `/health/db` | public | Check PostgreSQL database reachability safely. |

## auth
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| POST | `/api/v1/auth/otp/request` | public | request code |
| POST | `/api/v1/auth/otp/verify` | public | verify code |
| GET | `/api/v1/auth/me` | signed in | me |
| POST | `/api/v1/auth/profile` | signed in | set profile |
| POST | `/api/v1/auth/households` | signed in | Make the signed-in user the owner of a household. Anyone can claim a household that has |
| GET | `/api/v1/auth/households` | signed in | Households the signed-in user belongs to, so a new phone knows what to download. |

## sync
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| POST | `/api/v1/sync/batch` | if REQUIRE_AUTH | Receive a batch of offline queue items and return per-item sync results. |
| GET | `/api/v1/sync/vets` | public | Vet directory for offline caching. Animals/cases pull awaits auth (BL-11.2). |
| GET | `/api/v1/sync/households/{household_id}/records` | signed in | What a member's phone should hold for one household (BL-2.4): animals, cases, |

## consents
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/households/{household_id}/consents` | signed in | get consents |
| PUT | `/api/v1/households/{household_id}/consents/{purpose}` | signed in | Only the household owner decides (ADR-019). |
| GET | `/api/v1/households/{household_id}/members` | signed in | list members |
| POST | `/api/v1/households/{household_id}/members` | signed in | Owner adds a member or a paravet. A paravet sees nothing until the owner also grants |
| DELETE | `/api/v1/households/{household_id}/members/{member_user_id}` | signed in | remove member |

## history
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/animals/{animal_id}/history` | signed in | Newest first, at most 200 entries. Members of the animal's household only. |

## photos
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| PUT | `/api/v1/photos/{photo_id}` | signed in | Idempotent by photo_id: sending the same bytes again returns `duplicate`; different |
| GET | `/api/v1/photos` | signed in | list photos |
| GET | `/api/v1/photos/{photo_id}` | signed in | download photo |
| DELETE | `/api/v1/photos/{photo_id}` | signed in | delete photo |

## cases
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/cases/{case_id}/summary` | if REQUIRE_AUTH | case summary |

## agent
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| POST | `/api/v1/agent/runs` | if REQUIRE_AUTH | start run |
| GET | `/api/v1/agent/runs/{run_id}` | if REQUIRE_AUTH | inspect run |
| POST | `/api/v1/agent/runs/{run_id}/approval` | if REQUIRE_AUTH | approve run action |
| POST | `/api/v1/agent/runs/{run_id}/outcome` | operator | record run outcome |
| POST | `/api/v1/agent/runs/{run_id}/external-response` | operator | record vet response |
| GET | `/api/v1/agent/runs/{run_id}/contact-attempts` | if REQUIRE_AUTH | Every vet contact attempt for the run and what came of it. Simulated until real |
| POST | `/api/v1/agent/runs/{run_id}/execute` | if REQUIRE_AUTH | Run the registered SIMULATED executor for the planned action (BL-6.2). |
| POST | `/api/v1/agent/maintenance/expire-vet-attempts` | operator | Worker tick: pending vet attempts older than the timeout count as 'no response' and the |

## approvals
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/agent/approvals/pending` | if REQUIRE_AUTH | pending approvals |
| GET | `/api/v1/agent/runs/{run_id}/approvals` | if REQUIRE_AUTH | run approval history |
| POST | `/api/v1/claims` | if REQUIRE_AUTH | create claim |
| GET | `/api/v1/claims/{claim_id}` | if REQUIRE_AUTH | read claim |
| PATCH | `/api/v1/claims/{claim_id}` | if REQUIRE_AUTH | edit claim |
| POST | `/api/v1/claims/{claim_id}/approval` | if REQUIRE_AUTH | decide claim |
| POST | `/api/v1/claims/{claim_id}/submit-simulated` | if REQUIRE_AUTH | submit claim |
| GET | `/api/v1/claims/{claim_id}/approvals` | if REQUIRE_AUTH | claim approval history |
| GET | `/api/v1/claims/{claim_id}/documents` | if REQUIRE_AUTH | Checklist of typical supporting documents (placeholder list, MV-8.2). No files stored. |
| PUT | `/api/v1/claims/{claim_id}/documents/{key}` | if REQUIRE_AUTH | set claim document |
| GET | `/api/v1/claims/{claim_id}/export` | if REQUIRE_AUTH | Draft export as plain text (printable) or JSON. No PDF: that needs a new dependency. |

## vets
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/vets/nearby` | public | Vets near a point, nearest first. The caller's location is not stored or logged. |

## knowledge
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| POST | `/api/v1/knowledge/sources` | admin list | Register a source. It starts PENDING_VET_REVIEW and is not used for answers. |
| GET | `/api/v1/knowledge/sources` | admin list | list sources |
| POST | `/api/v1/knowledge/sources/{source_id}/document` | admin list | upload document |
| POST | `/api/v1/knowledge/sources/{source_id}/review` | admin list | Record a human review decision. There is no login yet, so the reviewer is a name only. |
| POST | `/api/v1/rag/answer` | if REQUIRE_AUTH | rag answer |

## coop
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/coop/summary` | admin list | Aggregate counts only: no household ids, names, tags or locations. Small groups are |
| GET | `/api/v1/coop/outbreak` | admin list | Case counts per coarse area cell (about 11 km) for the last N days. Only cases whose |

## roles, cooperatives, vet
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/roles/forms` | signed in | The fields each role asks for, the notice version and the roles kept for later |
| GET | `/api/v1/roles/mine` | signed in | The caller's roles and their status |
| POST | `/api/v1/roles/requests` | signed in | Ask for a role; needs `accepted_notice`; unknown keys refused |
| GET | `/api/v1/roles/requests` | operator | Pending requests with phone, name and details |
| POST | `/api/v1/roles/{id}/decision` | operator | Approve or reject; cooperative staff need `cooperative_id`, vets need `vet_id`; own request refused (403) |
| GET | `/api/v1/roles/audit` | operator | History of role changes |
| GET, POST | `/api/v1/cooperatives` | signed in / operator | List, create |
| PUT | `/api/v1/households/{id}/cooperative` | household owner | Choose or clear the cooperative that counts this household |
| GET | `/api/v1/vet/inbox` | verified vet | Cases sent to this vet; no location |
| POST | `/api/v1/vet/requests/{run_id}/answer` | the vet being asked | `{accept}`; on no, the next nearest vet is tried |
| POST, GET | `/api/v1/cases/{id}/vet-notes` | verified vet (write) / case roles and that vet (read) | Diagnosis, treatment, follow-up notes written by the vet |

## transport
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| POST, GET | `/api/v1/households/{id}/transport-requests` | household roles | Ask for a vehicle (the owner may approve in the same step); list |
| GET | `/api/v1/transport-requests/{id}` | household roles | Status, radius, driver once one accepted |
| POST | `/api/v1/transport-requests/{id}/decision` | household owner | Approve or refuse sharing; only a yes starts the search |
| POST | `/api/v1/transport-requests/{id}/widen` | household roles | Ask drivers one step further (5, 10, 20 km) |
| GET | `/api/v1/transport-requests/{id}/call-list` | household roles | Drivers who chose to be listed, after approval |
| POST | `/api/v1/transport-requests/{id}/cancel` | household roles | Cancel; offers are withdrawn |
| GET, PUT | `/api/v1/driver/profile` | verified driver | Availability, call-list choice, base place (needs consent) |
| GET | `/api/v1/driver/offers` | verified driver | Offers; pickup and phone only on the accepted one |
| POST | `/api/v1/driver/offers/{id}/accept`, `/decline` | verified driver | First accept wins; later ones get 409 |
| POST | `/api/v1/driver/trips/{request_id}/status` | the winning driver | on_the_way, picked_up, delivered, in that order |

## offers
| Method | Path | Access | Purpose |
| :-- | :-- | :-- | :-- |
| GET | `/api/v1/offers?kind=&district=` | public | Approved offers in one district; no animal or household input |
| GET | `/api/v1/offers/districts` | public | Districts that have an approved offer |
| POST, GET | `/api/v1/supplier/offers` | verified supplier | Propose an offer (pending until approved); list mine |
| POST | `/api/v1/supplier/offers/{id}/withdraw` | verified supplier | Withdraw |
| GET | `/api/v1/supplier/contacts` | verified supplier | Families whose owner approved sharing |
| GET, POST | `/api/v1/offers/review`, `/api/v1/offers/{id}/decision` | operator | Approve or reject proposed offers |
| POST | `/api/v1/offers/{id}/contact-requests` | household roles | Ask a shop to contact the household (owner may approve in the same step) |
| GET | `/api/v1/households/{id}/supplier-contacts` | household roles | The household's asks |
| POST | `/api/v1/supplier-contacts/{id}/decision` | household owner | Approve or refuse sharing a name and phone |

## Errors
Errors return `{"error": {"code", "message", "details"}, "detail"}`.

## Sync batch
Each item has an id, `action_type` (`animal.upsert`, `animal.delete`, `case.upsert`, `vaccination.upsert`, `breeding.upsert`, `health.upsert`), payload, idempotency key and base version. A repeated key returns the first result; a stale version returns a conflict and changes nothing. See `11-sync-engine.md` and `16-sync-conflicts-and-pull.md`.

## Limits
No pagination. Rate limiting covers only OTP requests.

`health.upsert` payload: `animal_id`, `event_type` (`not_eating`, `fever`, `low_milk`, `loose_dung`, `cough`, `injury`, `vet_visit`, `other`, `follow_up`), `observed_on` (not in the future), and optionally `case_id` (a case of the same animal), `notes` (500), `follow_up_on` (not before `observed_on`), `follow_up_done_on`. It replaces the whole record. The household records pull returns these as `health_events`.

### Case timeline and chosen vet (phase F)
`GET /api/v1/cases/{case_id}/timeline` (household member): `state`, the latest `run_id` and `action_id`, and `events` (`at`, `kind`, `vet_name`, `by`, `verified`, `simulated`), built only from recorded case, run, approval and contact-attempt rows.

`POST /api/v1/agent/runs` takes an optional `vet_id`. That vet is asked first and is part of what the owner approves; changing it after approval blocks sending. A closed case is refused (409).

`case.upsert` with status `closed` or `resolved` stops the case's unfinished runs. `triage_metadata` and `latitude`/`longitude` left out of an update now keep the stored values.
