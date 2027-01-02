# Groups and record sharing in brief

[Detailed guide](./owner-based-sharing.md) · [Worked example](./owner-based-sharing.md#4-who-can-read-each-lead) · [Table definitions](./owner-based-sharing.md#5-the-five-sharing-tables)

**A profile answers “May I read leads?” Sharing answers “Which leads may I read?”** Both checks must pass. Ownership, a managerial role or an invitation cannot override a denied permission.

## The model

- Each user has **one role**, such as Sales Manager. A role can combine several **profiles**, such as Sales and Reporting. For a given action, an explicit deny wins. With no allow, deny.
- A **group** is a set of people. Add users directly or include everyone who holds a selected role. Adding someone to Finance does not make them an Accountant.
- A record has a **current owner**. For team sharing, the product also identifies the **responsible team**. Rahul may work in two cities, but his Mumbai lead belongs to one team.
- A **rule** selects the sharing mechanisms available in a module. A **grant** names a specific source and recipient. Leads has one rule and can have many grants.

## One module, three switches, one-record exceptions

| Way to read | Example | What qualifies |
|---|---|---|
| Ownership | Rahul reads his own leads | He owns the record. |
| User sharing | Priya covers Rahul's work | Switch on and a Rahul → Priya grant for Leads. |
| Role hierarchy | Sneha supervises Sales Executives | Switch on and her role is above the owner's role. |
| Group sharing | Finance reviews Mumbai leads | Switch on, a Mumbai Sales → Finance grant, and the reader belongs to Finance. |
| Record invitation | Dev reviews Lead 105 only | The owner invited Dev or one of his groups to that record. |

The three switches can operate together. Start with all off. Ownership and individual invitations still work in a configured module.

## Why removing one grant may leave access

Rahul owns Mumbai Lead 105 and Delhi Lead 106. Finance can read Mumbai leads. Rahul invites both Neha from Finance and Dev to 105.

- Neha sees 105 through Finance and her invitation. Removing her invitation leaves Finance access.
- Dev sees only 105. Removing his invitation ends his access if no other path applies.
- A profile denial blocks both people even if the invitations remain.

The owner may invite eligible readers to one record under the proposed policy. Administrators manage broad grants. Sharing never grants editing, exporting or resharing rights. There is no new `share` permission action.

## What the migrations define

**11 core tables + 5 sharing tables = 16 framework tables.** The [migrations](./backend/new_migrations/) define storage and constraints. The backend must still enforce visibility on every request.

| Table | Stores |
|---|---|
| `groups` | Team identities |
| `user_groups` | Direct memberships |
| `group_roles` | Roles whose members join a group automatically |
| `sharing_rules` | One configuration per participating module |
| `sharing_grants` | User, team and individual record grants across modules |

**At scale**, one team grant can cover a million documents. Sharing a million documents individually creates a million grant rows per recipient. [Indexes and query planning](./owner-based-sharing.md#what-happens-with-a-million-documents) matter most for individual invitations and large lists.

The count assumes one organization and one application, with the product supplying record IDs, owners and responsible teams. **A team grant limits only that path.** If a city must never see another city's data, enforce that boundary before considering any sharing path.
