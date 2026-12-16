# Demo stories: roles, vehicles and supplier offers

Everything here uses made-up people and runs only in a development demo (`SEED_DEMO=true`,
test sign-in on). These are written storyboards to follow while recording. **No video has been
recorded or checked by a person.** Sign-in code appears on screen in the demo.

## Made-up people for every role (added in Phase 4)

| Phone | Who | Role |
| :-- | :-- | :-- |
| `+910000010001` | DEMO Savitha, presenter, owner of household 1 | household owner, cooperative list in settings |
| `+910000010002` | DEMO Ramesh, owner of household 2 | household owner (a different family) |
| `+910000020001` | DEMO Mahadevi | cooperative staff, pinned to the DEMO cooperative |
| `+910000020002` | DEMO Prakash | insurer (role only; no insurer screen yet) |
| `+910000020003` | DEMO Dr. Anand | vet (linked to a directory vet in the live database) |
| `+910000020004`, `20005` | DEMO Rangappa, Siddappa | drivers about 2 km and 7 km away, on the call list |
| `+910000020006` | DEMO Dasappa | driver about 15 km away, not on the call list |
| `+910000020007` | DEMO Gokula Feeds | feed supplier (offer already approved) |
| `+910000020008` | DEMO Kamadhenu Vet Medicals | medicine shop (listed by name only) |

The demo operator is `+910000020009`: only that number can verify requests and approve offers.
Start on the login page and choose who you are; each verified role gets its own screen.

## Story 1: a family with no vehicle (about 3 minutes)

1. Sign in as Savitha. More, "Need a vehicle for your animals?". Say what the note says:
   no price is set, and nothing is shared until the owner approves.
2. Fill: 2 animals, place "Near the temple", latitude 13.00, longitude 77.60. Press Ask.
   The card says *Waiting for the owner to approve*. Point out that no driver has been asked.
3. Press *Approve and ask drivers*. The card says drivers were asked within 5 km (two in the
   demo). Say: nobody was messaged, the request waits in each driver's app (simulated).
4. In a second window sign in as Rangappa (a driver). Open More: a driver sees "2 animals ·
   2 km" and **not** the place. Press *Yes, I can take it*: now the place and phone show.
5. Back in Savitha's window: *a driver said yes*, with a Call link. Step through the driver's
   buttons (on the way, picked up, delivered) and show the owner's card follow.
6. Optional: ask again, widen to 10 km, and show the call list when nobody accepts.

Say out loud: urgent vet help is separate and is never delayed by this.

## Story 2: who sees what (about 2 minutes)

Sign in as each person in turn from the login page and show how different it is:
Savitha sees her household and transport; Ramesh cannot see her animals; Mahadevi sees only
counts for her cooperative (groups under five are hidden); Dr. Anand sees only the cases sent
to him and writes his own notes; a driver sees offers but never a family's animals; Gokula
Feeds sees families only after an owner approved sharing. The table to read from is
`docs/ROLES-AND-PERMISSIONS.md` (generated from the code).

## Story 3: the closable supplier panel (about 1 minute)

1. As Ramesh on Home: the pop-up is labelled *Advertisement*. Pick "DEMO District".
2. Feed shows Gokula; Medicine shops shows Kamadhenu with a name and place only: no product, no
   price. Both say "made-up example".
3. Press *Ask them to contact me*: it asks before sharing, and only the owner can say yes.
4. Close the panel with the × button: it stays away for 7 days, also after a reload.
5. A family with an open urgent case (Savitha) does not get the pop-up; use Ramesh
   (`+910000010002`) to show it.

## What this does not show

Real SMS or push, real drivers, road distance, payments, a real vet reply, or any claim that a
supplier's product is good for an animal.

## Sign-in (replaces the code by phone)
Sign in with a username and password. Demo usernames: the family owner's first name in lower case
(`savitha`, `ramesh`, ...), and `coop`, `insurer`, `vet`, `driver1`-`driver3`, `feed`, `medicine`,
`operator`. All use the `DEMO_PASSWORD` setting (default in `backend/app/core/config.py`).

## Demo history for every role

From `backend/`, to fill your own development accounts as well as the demo ones:

    ../pashumitra/bin/python -m app.services.demo_activity <username> <username>

Everything it adds is made up, and nobody is contacted.

## Administrator

From `backend/` (in the release: `docker compose ... exec api`):

    python -m app.services.grant_admin <username>
    python -m app.services.grant_admin --remove <username>
