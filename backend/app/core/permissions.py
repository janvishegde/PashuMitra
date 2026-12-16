"""Who may do what: the one table behind role-based access (Phase 1).

Every API route must be listed in ``ROUTE_PERMISSIONS``. A route that is missing is refused
(see ``app.api.access``), and a test fails, so a new route can never ship without someone
deciding who may call it. ``docs/ROLES-AND-PERMISSIONS.md`` is generated from this file.

Two layers decide access:

* Platform level (this file, enforced centrally): public, signed in, or a platform role such
  as operator. Platform roles live in ``user_roles``.
* Household level (enforced in the route, using ``household_members``): owner, member, or a
  paravet the owner has granted. ``Permission.household_roles`` records who passes, so the
  table is complete and a test checks it against the real behaviour.
"""

from dataclasses import dataclass, field

PUBLIC = "public"
SIGNED_IN = "signed_in"
SIGNED_IN_IF_CONFIGURED = "signed_in_if_configured"
PLATFORM_ROLE = "platform_role"

# Household roles: who someone is inside one household (household_members).
HOUSEHOLD_ROLES = ("owner", "member", "paravet")
# Platform roles: who someone is across the platform (user_roles).
PLATFORM_ROLES = (
    "operator",
    "knowledge_admin",
    "cooperative_staff",
    "vet",
    "insurer",
    "supplier",
    "driver",
    "janai_helper",
    "admin",
)
ALL_ROLES = HOUSEHOLD_ROLES + PLATFORM_ROLES

# Roles nobody can ask for themselves: only an existing operator or the legacy allow-list
# (OPERATOR_PHONES, KNOWLEDGE_ADMIN_PHONES, COOP_ADMIN_PHONES) can give them.
GRANTED_ONLY_ROLES = ("operator", "knowledge_admin", "admin")


@dataclass(frozen=True)
class Permission:
    key: str
    kind: str
    summary: str
    platform_role: str | None = None
    # For household-level checks done in the route: which household roles pass.
    household_roles: tuple[str, ...] = field(default_factory=tuple)
    # Plain-language note shown in the generated document.
    note: str = ""
    # Clinical roles are never open, even in development: the caller must hold the role.
    strict: bool = False


def _p(key: str, kind: str, summary: str, **kw: object) -> tuple[str, Permission]:
    return key, Permission(key=key, kind=kind, summary=summary, **kw)  # type: ignore[arg-type]


PERMISSIONS: dict[str, Permission] = dict(
    [
        _p("health.read", PUBLIC, "See that the service is up"),
        _p("directory.read", PUBLIC, "Search the vet and paravet directory",
           note="Directory entries only; no household data."),
        _p("auth.sign_in", PUBLIC, "Ask for a sign-in code and sign in",
           note="Codes are limited per address."),
        _p("account.manage", SIGNED_IN, "See and change your own profile and households"),
        _p("household.read", SIGNED_IN, "Download a household's records",
           household_roles=("owner", "member", "paravet"),
           note="A paravet only while the owner's assisted-entry consent is on."),
        _p("household.consents.read", SIGNED_IN, "See a household's consents",
           household_roles=("owner", "member", "paravet")),
        _p("household.consents.change", SIGNED_IN, "Change a household's consents",
           household_roles=("owner",), note="ADR-019: the owner decides."),
        _p("household.members", SIGNED_IN, "See, add and remove household members",
           household_roles=("owner",)),
        _p("animal.history", SIGNED_IN, "See an animal's change history",
           household_roles=("owner", "member", "paravet")),
        _p("photos.manage", SIGNED_IN, "Upload, list, view and delete animal photos",
           household_roles=("owner", "member", "paravet")),
        _p("records.sync", SIGNED_IN_IF_CONFIGURED, "Send saved changes from the phone",
           note="Without sign-in only in development; the household is checked per record."),
        _p("cases.read", SIGNED_IN_IF_CONFIGURED, "See a case timeline and summary",
           household_roles=("owner", "member", "paravet")),
        _p("agent.run", SIGNED_IN_IF_CONFIGURED, "Ask for help on a case and follow it",
           household_roles=("owner", "member", "paravet")),
        _p("agent.approve", SIGNED_IN_IF_CONFIGURED, "Approve or refuse a help request",
           household_roles=("owner",), note="ADR-019: only the household owner approves."),
        _p("approvals.read", SIGNED_IN_IF_CONFIGURED, "See what is waiting for approval",
           household_roles=("owner", "member", "paravet")),
        _p("claims.manage", SIGNED_IN_IF_CONFIGURED, "Start, edit and export a claim draft",
           household_roles=("owner", "member", "paravet")),
        _p("claims.approve", SIGNED_IN_IF_CONFIGURED, "Approve or refuse a claim draft",
           household_roles=("owner",)),
        _p("knowledge.ask", SIGNED_IN_IF_CONFIGURED, "Ask the guideline assistant a question"),
        _p("roles.forms", SIGNED_IN, "See what each role asks for when requested"),
        _p("roles.mine", SIGNED_IN, "See your own roles and requests"),
        _p("roles.request", SIGNED_IN, "Ask for a role (it gives no access until verified)"),
        _p("roles.review", PLATFORM_ROLE, "See role requests, decide them, read the history",
           platform_role="operator"),
        _p("cooperatives.list", SIGNED_IN, "See cooperative names"),
        _p("cooperatives.manage", PLATFORM_ROLE, "Create a cooperative", platform_role="operator"),
        _p("household.cooperative", SIGNED_IN, "Choose the cooperative a household shares with",
           household_roles=("owner",)),
        _p("vet.inbox", PLATFORM_ROLE, "See cases sent to you", platform_role="vet", strict=True),
        _p("insurer.claims", PLATFORM_ROLE, "See claims families sent (no names)",
           platform_role="insurer", strict=True),
        _p("vet.notes.write", PLATFORM_ROLE, "Record a diagnosis or treatment on your case",
           platform_role="vet", strict=True,
           note="The only place a diagnosis or treatment can appear."),
        _p("vet.notes.read", SIGNED_IN, "Read a case's vet notes",
           household_roles=("owner", "member", "paravet"),
           note="Also the vet the case was sent to."),
        _p("transport.request", SIGNED_IN, "Ask for a vehicle; see and cancel requests",
           household_roles=("owner", "member", "paravet"),
           note="Nothing goes to a driver until the owner approves."),
        _p("transport.approve", SIGNED_IN, "Approve or refuse sharing the pickup place",
           household_roles=("owner",), note="ADR-019: only the household owner approves."),
        _p("driver.profile", PLATFORM_ROLE, "Set availability and a coarse home base",
           platform_role="driver", strict=True,
           note="A place is stored only with the driver's consent and is rounded."),
        _p("driver.offers", PLATFORM_ROLE, "See, accept or decline offers and update a trip",
           platform_role="driver", strict=True,
           note="Before accepting, a driver sees only a distance and an animal count."),
        _p("offers.list", PUBLIC, "See approved supplier offers in one district",
           note="Takes a district only: no animal, case or household can change what is shown."),
        _p("offers.contact", SIGNED_IN, "Ask a supplier to get in touch; see the household's asks",
           household_roles=("owner", "member", "paravet"),
           note="The supplier learns a name and phone only after the owner approves."),
        _p("offers.contact.approve", SIGNED_IN, "Approve sharing a name and phone with a supplier",
           household_roles=("owner",), note="ADR-019: only the household owner approves."),
        _p("supplier.offers", PLATFORM_ROLE, "Propose and withdraw offers; see approved contacts",
           platform_role="supplier", strict=True),
        _p("offers.review", PLATFORM_ROLE, "Approve or reject proposed supplier offers",
           platform_role="operator"),
        _p("operator.maintenance", PLATFORM_ROLE, "Record vet outcomes and run maintenance",
           platform_role="operator",
           note="What these routes record must not come from a household."),
        _p("knowledge.manage", PLATFORM_ROLE, "Add, review and verify knowledge sources",
           platform_role="knowledge_admin"),
        _p("admin.view", PLATFORM_ROLE, "See everything in the app (read only)",
           platform_role="admin", strict=True,
           note="Given only from the server. Never passwords, tokens or codes."),
        _p("admin.manage", PLATFORM_ROLE, "Reset passwords, sign people out, manage roles",
           platform_role="admin", strict=True,
           note="Never on yourself or another admin. Every action is recorded."),
        _p("coop.view", PLATFORM_ROLE, "See cooperative counts and the outbreak map",
           platform_role="cooperative_staff",
           note="Counts only; groups under five are hidden."),
    ]
)

ROUTE_PERMISSIONS: dict[tuple[str, str], str] = {
    ("GET", "/health"): "health.read",
    ("GET", "/health/db"): "health.read",
    ("GET", "/api/v1/vets/nearby"): "directory.read",
    ("GET", "/api/v1/sync/vets"): "directory.read",
    ("POST", "/api/v1/auth/register"): "auth.sign_in",
    ("POST", "/api/v1/auth/login"): "auth.sign_in",
    ("POST", "/api/v1/auth/otp/request"): "auth.sign_in",
    ("POST", "/api/v1/auth/otp/verify"): "auth.sign_in",
    ("GET", "/api/v1/auth/me"): "account.manage",
    ("POST", "/api/v1/auth/profile"): "account.manage",
    ("GET", "/api/v1/roles/forms"): "roles.forms",
    ("GET", "/api/v1/roles/mine"): "roles.mine",
    ("POST", "/api/v1/roles/requests"): "roles.request",
    ("GET", "/api/v1/roles/requests"): "roles.review",
    ("POST", "/api/v1/roles/{role_id}/decision"): "roles.review",
    ("GET", "/api/v1/roles/audit"): "roles.review",
    ("GET", "/api/v1/cooperatives"): "cooperatives.list",
    ("POST", "/api/v1/cooperatives"): "cooperatives.manage",
    ("PUT", "/api/v1/households/{household_id}/cooperative"): "household.cooperative",
    ("GET", "/api/v1/vet/inbox"): "vet.inbox",
    ("POST", "/api/v1/vet/requests/{run_id}/answer"): "vet.inbox",
    ("GET", "/api/v1/insurer/claims"): "insurer.claims",
    ("GET", "/api/v1/admin/overview"): "admin.view",
    ("GET", "/api/v1/admin/users/{user_id}"): "admin.manage",
    ("POST", "/api/v1/admin/users/{user_id}/password"): "admin.manage",
    ("POST", "/api/v1/admin/users/{user_id}/sign-out"): "admin.manage",
    ("POST", "/api/v1/admin/roles/{role_id}/suspend"): "admin.manage",
    ("POST", "/api/v1/admin/roles/{role_id}/restore"): "admin.manage",
    ("POST", "/api/v1/admin/shops/{offer_id}/hide"): "admin.manage",
    ("POST", "/api/v1/cases/{case_id}/vet-notes"): "vet.notes.write",
    ("GET", "/api/v1/cases/{case_id}/vet-notes"): "vet.notes.read",
    ("POST", "/api/v1/households/{household_id}/transport-requests"): "transport.request",
    ("GET", "/api/v1/households/{household_id}/transport-requests"): "transport.request",
    ("GET", "/api/v1/transport-requests/{request_id}"): "transport.request",
    ("POST", "/api/v1/transport-requests/{request_id}/widen"): "transport.request",
    ("GET", "/api/v1/transport-requests/{request_id}/call-list"): "transport.request",
    ("POST", "/api/v1/transport-requests/{request_id}/cancel"): "transport.request",
    ("POST", "/api/v1/transport-requests/{request_id}/decision"): "transport.approve",
    ("GET", "/api/v1/driver/profile"): "driver.profile",
    ("PUT", "/api/v1/driver/profile"): "driver.profile",
    ("GET", "/api/v1/driver/offers"): "driver.offers",
    ("POST", "/api/v1/driver/offers/{offer_id}/accept"): "driver.offers",
    ("POST", "/api/v1/driver/offers/{offer_id}/decline"): "driver.offers",
    ("POST", "/api/v1/driver/trips/{request_id}/status"): "driver.offers",
    ("GET", "/api/v1/offers"): "offers.list",
    ("GET", "/api/v1/offers/districts"): "offers.list",
    ("POST", "/api/v1/offers/{offer_id}/contact-requests"): "offers.contact",
    ("GET", "/api/v1/households/{household_id}/supplier-contacts"): "offers.contact",
    ("POST", "/api/v1/supplier-contacts/{contact_id}/decision"): "offers.contact.approve",
    ("POST", "/api/v1/supplier/offers"): "supplier.offers",
    ("GET", "/api/v1/supplier/offers"): "supplier.offers",
    ("POST", "/api/v1/supplier/offers/{offer_id}/withdraw"): "supplier.offers",
    ("GET", "/api/v1/supplier/contacts"): "supplier.offers",
    ("GET", "/api/v1/offers/review"): "offers.review",
    ("POST", "/api/v1/offers/{offer_id}/decision"): "offers.review",
    ("POST", "/api/v1/auth/households"): "account.manage",
    ("GET", "/api/v1/auth/households"): "account.manage",
    ("GET", "/api/v1/sync/households/{household_id}/records"): "household.read",
    ("POST", "/api/v1/sync/batch"): "records.sync",
    ("GET", "/api/v1/households/{household_id}/consents"): "household.consents.read",
    ("PUT", "/api/v1/households/{household_id}/consents/{purpose}"): "household.consents.change",
    ("GET", "/api/v1/households/{household_id}/members"): "household.members",
    ("POST", "/api/v1/households/{household_id}/members"): "household.members",
    ("DELETE", "/api/v1/households/{household_id}/members/{member_user_id}"): "household.members",
    ("GET", "/api/v1/animals/{animal_id}/history"): "animal.history",
    ("PUT", "/api/v1/photos/{photo_id}"): "photos.manage",
    ("GET", "/api/v1/photos"): "photos.manage",
    ("GET", "/api/v1/photos/{photo_id}"): "photos.manage",
    ("DELETE", "/api/v1/photos/{photo_id}"): "photos.manage",
    ("GET", "/api/v1/cases/{case_id}/timeline"): "cases.read",
    ("GET", "/api/v1/cases/{case_id}/summary"): "cases.read",
    ("POST", "/api/v1/agent/runs"): "agent.run",
    ("GET", "/api/v1/agent/runs/{run_id}"): "agent.run",
    ("GET", "/api/v1/agent/runs/{run_id}/contact-attempts"): "agent.run",
    ("POST", "/api/v1/agent/runs/{run_id}/execute"): "agent.run",
    ("POST", "/api/v1/agent/runs/{run_id}/approval"): "agent.approve",
    ("POST", "/api/v1/agent/runs/{run_id}/outcome"): "operator.maintenance",
    ("POST", "/api/v1/agent/runs/{run_id}/external-response"): "operator.maintenance",
    ("POST", "/api/v1/agent/maintenance/expire-vet-attempts"): "operator.maintenance",
    ("GET", "/api/v1/agent/approvals/pending"): "approvals.read",
    ("GET", "/api/v1/agent/runs/{run_id}/approvals"): "approvals.read",
    ("GET", "/api/v1/claims/{claim_id}/approvals"): "approvals.read",
    ("POST", "/api/v1/claims"): "claims.manage",
    ("GET", "/api/v1/claims/{claim_id}"): "claims.manage",
    ("PATCH", "/api/v1/claims/{claim_id}"): "claims.manage",
    ("POST", "/api/v1/claims/{claim_id}/submit-simulated"): "claims.manage",
    ("GET", "/api/v1/claims/{claim_id}/documents"): "claims.manage",
    ("PUT", "/api/v1/claims/{claim_id}/documents/{key}"): "claims.manage",
    ("GET", "/api/v1/claims/{claim_id}/export"): "claims.manage",
    ("POST", "/api/v1/claims/{claim_id}/approval"): "claims.approve",
    ("POST", "/api/v1/rag/answer"): "knowledge.ask",
    ("POST", "/api/v1/knowledge/sources"): "knowledge.manage",
    ("GET", "/api/v1/knowledge/sources"): "knowledge.manage",
    ("POST", "/api/v1/knowledge/sources/{source_id}/document"): "knowledge.manage",
    ("POST", "/api/v1/knowledge/sources/{source_id}/review"): "knowledge.manage",
    ("GET", "/api/v1/coop/summary"): "coop.view",
    ("GET", "/api/v1/coop/outbreak"): "coop.view",
}
