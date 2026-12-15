"""Renders docs/ROLES-AND-PERMISSIONS.md from the permission table, so the document can
never disagree with the code. Run scripts/export_permissions.py to rewrite it."""

from app.core.permissions import (
    HOUSEHOLD_ROLES,
    PERMISSIONS,
    PLATFORM_ROLE,
    PUBLIC,
    ROUTE_PERMISSIONS,
    SIGNED_IN,
    SIGNED_IN_IF_CONFIGURED,
)

# role, where it lives, stakeholder source, who they are, what they never see, state
ROLE_ROWS = [
    ("Visitor (not signed in)", "none", "Existing",
     "Uses the app on their own phone; can read the vet directory.",
     "Anything stored on the server for a household.", "Built"),
    ("owner", "Household", "Book: primary user",
     "Everything for their own household; the only one who approves.",
     "Other households.", "Built"),
    ("member", "Household", "Book: woman caring for animals daily, family",
     "Records, logs and cases for the household.", "Approvals and member changes.", "Built"),
    ("paravet", "Household", "Book: assisted user and sync bridge",
     "The households that granted assisted entry.",
     "Any household without the grant; the grant can be withdrawn at any time.",
     "Built (the paravet batch view is not)"),
    ("janai_helper", "Platform", "Book: JanAI Cafe, assisted path",
     "Document and onboarding help for an owner, by grant.", "Anything without a grant.",
     "Reserved"),
    ("vet", "Platform", "Book: receives escalations, keeps diagnosis and treatment",
     "Cases sent to them; the only role that records diagnosis and treatment.",
     "Cases not sent to them.", "Built: request, verification, inbox, notes"),
    ("cooperative_staff", "Platform, scoped to a cooperative", "Book: dashboard user",
     "Counts and the outbreak map.", "Individual households.",
     "Built: scoped to households that chose the cooperative"),
    ("insurer", "Platform", "Book: possible paying customer",
     "Claims a family chose to share.", "Anything not shared.",
     "Can request a role; no insurer views yet"),
    ("supplier", "Platform", "Book: feed and medicine suppliers, later phase",
     "Their own offers and view counts.", "Any household or animal data.",
     "Can request a role; offers in Phase 4"),
    ("driver", "Platform", "Added by the project team",
     "Transport offers nearby and their own trips.",
     "Household details until a trip is accepted.", "Can request a role; transport in Phase 3"),
    ("operator", "Platform", "Existing",
     "Verifies roles, records vet outcomes, runs maintenance.",
     "Nothing is hidden by design, so every change is logged.", "Built"),
    ("knowledge_admin", "Platform", "Existing",
     "Adds and reviews knowledge sources.", "Household data.", "Built"),
]

WHO = {
    PUBLIC: "Anyone",
    SIGNED_IN: "Any signed-in user",
    SIGNED_IN_IF_CONFIGURED: "Any signed-in user (open without sign-in only in development)",
}


def _routes_for(key: str) -> list[str]:
    return sorted(f"{m} {p}" for (m, p), k in ROUTE_PERMISSIONS.items() if k == key)


def render_markdown() -> str:
    out = [
        "# Roles and permissions",
        "",
        "Generated from `backend/app/core/permissions.py` by `scripts/export_permissions.py`.",
        "Do not edit by hand: a test fails if this file differs from the code.",
        "",
        "## Roles",
        "",
        "| Role | Level | Stakeholder | Can | Never sees | State |",
        "| :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for r in ROLE_ROWS:
        out.append("| " + " | ".join(r) + " |")
    out += [
        "",
        "Household roles live in `household_members`. Platform roles live in `user_roles`. "
        "One person may hold several.",
        "",
        "## What each route needs",
        "",
        "Every API route must be listed here; an unlisted route is refused and a test fails.",
        "",
        "| Permission | Who | What it allows | Routes | Note |",
        "| :--- | :--- | :--- | :--- | :--- |",
    ]
    for p in PERMISSIONS.values():
        who = f"Platform role `{p.platform_role}`" if p.kind == PLATFORM_ROLE else WHO[p.kind]
        routes = "<br>".join(f"`{r}`" for r in _routes_for(p.key))
        out.append(f"| `{p.key}` | {who} | {p.summary} | {routes} | {p.note} |")
    out += [
        "",
        "## Inside a household",
        "",
        "These are checked by the route, because they depend on which household is asked about.",
        "A paravet counts only while the owner has granted assisted entry.",
        "",
        "| Permission | " + " | ".join(HOUSEHOLD_ROLES) + " |",
        "| :--- | " + " | ".join(":---:" for _ in HOUSEHOLD_ROLES) + " |",
    ]
    for p in PERMISSIONS.values():
        if p.household_roles:
            cells = ["yes" if r in p.household_roles else "no" for r in HOUSEHOLD_ROLES]
            out.append(f"| `{p.key}` | " + " | ".join(cells) + " |")
    out += [
        "",
        "## How platform roles are given",
        "",
        "- **Settings (existing):** a phone in `OPERATOR_PHONES`, `KNOWLEDGE_ADMIN_PHONES` or "
        "`COOP_ADMIN_PHONES` holds that role. Signing in writes a matching row, so the history "
        "is in the database.",
        "- **Asking:** anyone can ask for a role except `operator` and `knowledge_admin`. The "
        "request is pending and gives no access until an operator approves it.",
        "- **Suspending** a role beats the settings list; **revoking** deletes the row.",
        "- **Nobody holds the role yet:** the routes are open in development and refused when "
        "sign-in is required.",
        "- Every request, grant, approval, rejection, suspension and revoke is written to "
        "`role_audit`, which survives a user being deleted. Denied calls are written to the "
        "server log, not the table, so a flood of bad calls cannot fill the database.",
        "",
        "## Not built yet",
        "",
        "- Insurer views, and the paravet batch view across households.",
        "- A way for an operator to check a real vet, driver or shop licence; today the "
        "operator decides from what the person typed.",
        "- Transport (Phase 3) and supplier offers (Phase 4).",
        "",
    ]
    return "\n".join(out)
