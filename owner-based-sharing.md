# Groups and record sharing

**Recommendation for this framework:** Give each module one sharing policy with three independent switches. Start with all three off. Enable only the paths a module needs. An authorized owner can still invite someone to read a single record in every configuration.

The study project keeps the [existing 12 tables](./backend/new_migrations/) unchanged and adds **five tables**, bringing the framework to **17 tables**. There is no new permission action. This is a design proposal, not a description of deployed behavior.

## Start with a real decision

Rahul owns Lead 105 for Mumbai Sales. Three people need to see it for three different reasons.

| Reader | Business reason | How much should they see? |
|---|---|---|
| Sneha, Sales Manager | Supervises the Sales Executive role | Leads owned by people in subordinate roles |
| Neha, Finance | Handles billing for Mumbai | Leads assigned to Mumbai Sales |
| Priya, covering Rahul's leave | Takes over his workload temporarily | Rahul's portfolio until coverage ends |

Rahul also wants a legal reviewer to see **only Lead 105**. Everyone in this example already has permission to read leads.

With one exclusive mode, the administrator must pick hierarchy, team sharing or portfolio coverage. They could invite everyone to individual records, but someone would have to repeat that work for each new lead. With independent switches, the first three relationships apply automatically. The legal reviewer gets a single invitation.

**One policy per module answers “which mechanisms can operate here?” Each grant answers “whose records can this person or group see?”** A module can have one policy and many grants.

## Reading guide

1. [Compare the two designs](#1-compare-the-two-designs)
2. [Configure a module](#2-configure-a-module)
3. [Understand ownership and groups](#3-understand-ownership-and-groups)
4. [Follow each access path](#4-follow-each-access-path)
5. [See who can read each lead](#5-see-who-can-read-each-lead)
6. [Plan the five new tables](#6-plan-the-five-new-tables)
7. [Enforce access in the backend](#7-enforce-access-in-the-backend)
8. [Explain and revoke access](#8-explain-and-revoke-access)
9. [Check the design before implementation](#9-check-the-design-before-implementation)
10. [Compare the proposal with the original requirements](#10-compare-the-proposal-with-the-original-requirements)

## 1. Compare the two designs

| Decision | One exclusive mode | Independent switches |
|---|---|---|
| What does an administrator select? | At most one broad mechanism | Any combination, including none |
| Can a manager and Finance both get automatic access for different reasons? | Only if one mechanism can express both relationships | Yes |
| Can the owner invite a reader to one record? | Yes | Yes |
| How easy is it to explain access? | Fewer paths to inspect | Must explain all matching paths |
| What happens when a grant is removed? | Another path such as ownership or a record invitation may remain | Any other qualifying path may remain |
| Framework table count | 17 | 17 |

Choose **exclusive mode** if company policy explicitly prohibits combining broad mechanisms. A single mode column makes that prohibition straightforward to enforce.

Choose **independent switches** for a reusable framework where different teams need overlapping access. An administrator can still turn on just one switch. That reproduces a single-mode configuration, but it does **not enforce exclusivity**. If exclusivity is a hard requirement, retain the earlier design.

A real-world comparison is [Microsoft Dataverse's record access model](https://learn.microsoft.com/en-us/power-platform/admin/how-record-access-determined). It checks privileges and then considers ownership, role access, sharing and hierarchy. It also explains why a user has access. Our proposed sharing rules are narrower because they only expand read visibility.

## 2. Configure a module

Each participating module gets one row in `sharing_rules`. The administrator controls three switches.

| Switch | When enabled | What enabling it does by itself |
|---|---|---|
| `user_sharing_enabled` | Allows one user's portfolio to be shared with another user | No extra readers until a matching grant exists |
| `role_hierarchy_enabled` | Allows superior roles to read records owned by subordinate roles | Can immediately expose existing records through the role tree |
| `group_sharing_enabled` | Allows a source team's records to be shared with a recipient group | No extra readers until a matching grant exists |

Before enabling hierarchy, preview its effect. Unlike the other two switches, it needs no individual grant rows.

### Possible configurations

| Module | User portfolios | Role hierarchy | Group rules | Record invitations |
|---|:---:|:---:|:---:|:---:|
| Leads | On | On | On | Available |
| Invoices | Off | On | On | Available |
| Employees | Off | On | Off | Available |
| Projects | On | Off | On | Available |
| Personal tasks | Off | Off | Off | Available |

These are examples, not defaults. **All off** means ownership plus explicit record invitations. There is no fourth switch for record invitations and no public visibility shortcut. The reader must always qualify through the profile.

An unconfigured module is different from a configured module with all switches off. Until an administrator onboards it, the sharing subsystem adds no visibility and accepts no grants. Existing module authorization still applies. An error while checking access must deny the request.

## 3. Understand ownership and groups

### What the product must tell the framework

| Fact | Meaning |
|---|---|
| Module and record ID | Which exact resource is being requested |
| Current owner | Whose portfolio contains the record and whose roles are evaluated |
| Responsible team | Which team's sharing rules apply to this record |
| Creator, if available | Historical information only |

An administrator may import a lead that Rahul owns. Creating it gives the administrator no continuing access through ownership.

These are inputs the product can supply from its existing data. They do not require altering existing tables. If a product cannot identify the responsible team, leave broad group sharing off for that module. A record without a team matches no source-team grant. It can still be shared individually with a group.

### One person on two teams

Rahul belongs to Mumbai Sales and Delhi Sales. Lead 101 is Mumbai work. Lead 102 is Delhi work. Finance has a grant for Mumbai Sales.

| How the source team is identified | Finance can see through this grant |
|---|---|
| Look up every team Rahul belongs to | Both 101 and 102 |
| Match the team responsible for each lead | Only 101 |

Use the second approach for separate portfolios. This distinction matters even when neither lead is confidential. Joining a new team should not reclassify all of Rahul's earlier work.

If the product only knows the owner, it cannot infer which of the two leads belongs to Mumbai. For products that need this distinction and cannot supply it, an optional sixth table called `record_context` can map (module_id, record_id) to the missing ownership or team facts. That variant has 18 framework tables. Avoid duplicating facts the product already maintains.

### Adding an entire role to a group

The Product Launch team needs every Sales Executive plus Sneha and Neha. Store one link to the role and two direct memberships.

| Table | Assignment |
|---|---|
| `group_roles` | Product Launch ← Sales Executive |
| `user_groups` | Product Launch ← Sneha |
| `user_groups` | Product Launch ← Neha |

Combine direct members with current holders of the linked roles. Count a user once even if they qualify in several ways. Match the exact active role. Its parent and child roles do not join automatically.

When a new Sales Executive joins, they immediately qualify for Product Launch. Removing their role removes only that membership path. Sneha stays if she has a direct assignment. Adding Neha directly never gives her the Sales Executive role.

**The source team belongs to the record. Recipient membership belongs to the viewer.** Check that both groups are active. A user must be active to receive access.

## 4. Follow each access path

### Ownership

The owner qualifies for their own record if the profile permits reading it. A change of owner moves the record to the new owner's portfolio. It does not automatically change the responsible team.

### User to user

An administrator grants Priya access to Rahul's Leads portfolio. She can read Rahul's current and future leads, including leads assigned to different teams. She does not receive records Rahul can merely read through another grant.

For temporary coverage, explicitly revoke the grant when leave ends. The proposed baseline has no automatic expiry. If the deadline must be enforced automatically, add an expiry field to the new grants table and evaluate it on every request.

### Role hierarchy

The proposal gives a superior role visibility into records owned by users in strictly subordinate roles.

```text
Director
├── Sales Manager
│   └── Sales Executive
└── Finance Manager
    └── Accountant
```

A Sales Manager qualifies for Sales Executives' records. A peer Executive and a Finance Manager do not qualify through that path. A Director qualifies in both branches. If users have several roles, any qualifying pair of active assigned roles is sufficient. Stop traversal at inactive roles.

If Delhi and Mumbai managers hold the same role, they can see the same subordinate roles' records. For “only my own reports”, the relevant relationship is `users.reports_to_user_id`. That is a different business policy. The role tree alone cannot distinguish two people with the same job title.

### Group to group

An administrator grants Mumbai Sales → Finance for Leads. The record must be assigned to Mumbai Sales and the reader must currently belong to Finance. The reverse direction requires its own grant. To share work among teammates, add Mumbai Sales → Mumbai Sales explicitly.

For cross-branch access, the Accounting group can include the Accountant role. Grant Sales → Accounting for invoices assigned to Sales. This does not imply every invoice owned by a Sales Executive belongs to Sales.

### One record to a user or group

**Proposed owner rule:** An active current owner who can read the record may invite eligible users or groups to read that record. The backend checks ownership and recipient eligibility. An ordinary reader or editor cannot issue invitations. Administrators manage broad grants and may revoke invitations. This rule adds no `share` action to the permissions table.

The owner opens Lead 105, selects the legal reviewer, and confirms the audience. Create one grant per recipient. A group invitation includes future members automatically. For a fixed audience, invite named people.

A group invitation to 105 still works when broad group sharing is off. The source is **one specific record**. It never includes 106, even if the same person owns both.

## 5. See who can read each lead

All three switches are on. Everyone below has profile permission to read Leads. Rahul and Amit are Sales Executives. Sneha is their Sales Manager. The other readers are outside that hierarchy.

| Lead | Owner | Responsible team |
|---|---|---|
| 105 | Rahul | Mumbai Sales |
| 106 | Rahul | Delhi Sales |
| 107 | Amit | Mumbai Sales |

The administrator grants Rahul → Priya and Mumbai Sales → Finance. Neha belongs to Finance. Rahul also invites Neha and Dev directly to Lead 105.

| Reader | 105 | 106 | 107 | Why |
|---|:---:|:---:|:---:|---|
| Rahul | Yes | Yes | — | Owns 105 and 106 |
| Amit | — | — | Yes | Owns 107 |
| Sneha | Yes | Yes | Yes | Superior role |
| Priya | Yes | Yes | — | Rahul's portfolio |
| Neha | Yes | — | Yes | Finance grant, plus a direct invitation to 105 |
| Dev | Yes | — | — | One record invitation |

Read the changes below independently, starting from this table each time.

- **Remove Neha's invitation.** She still sees 105 through Finance.
- **Turn off group sharing.** Neha loses 107 and keeps 105 through her invitation. Sneha and Priya are unaffected.
- **Turn off hierarchy.** Sneha loses all three through that path. The other grants continue.
- **Deny Priya read permission.** She sees no leads, despite the portfolio grant.
- **Turn off all three switches.** Rahul and Amit retain their own leads. Neha and Dev retain their invitations to 105.

## 6. Plan the five new tables

Keep all 12 current tables, their constraints, and the existing permission actions unchanged. The filenames below describe future migrations. The first three links point to older structures that can be reused.

| Planned migration | Purpose | Main constraints |
|---|---|---|
| [13_groups.js](./backend/migrations/10_groups.js) | Named audiences | Primary key id, unique code, name, description, active flag, audit fields and version |
| [14_user_groups.js](./backend/migrations/11_user_groups.js) | Direct membership | Primary key (user_id, group_id), reverse index (group_id, user_id) |
| [15_group_roles.js](./backend/migrations/12_group_roles.js) | Include everyone holding a selected role | Primary key (group_id, role_id), reverse index (role_id, group_id) |
| 16_sharing_rules.js | One configuration per participating module | Primary key module_id, three required switches |
| 17_sharing_grants.js | All portfolio grants, team grants and record invitations | One source and one recipient per row |

Use foreign keys for users, groups, roles and modules. Membership links retain assigned_at and assigned_by. If the optional primary group in the FRD is needed, allow at most one primary direct membership per user. Use it as a suggested selection only.

### Table 16 · sharing_rules

| Column | Definition |
|---|---|
| `module_id` | Primary key and foreign key to modules.id |
| `user_sharing_enabled` | Boolean, required, default false |
| `role_hierarchy_enabled` | Boolean, required, default false |
| `group_sharing_enabled` | Boolean, required, default false |
| `created_at`, `created_by` | Creation time and user reference |
| `updated_at`, `updated_by` | Last change time and user reference |
| `version` | Required integer starting at 1 for concurrent edits |

The primary key permits at most one row per module. Create that row when onboarding each participating module. A policy with all three switches off is valid. There is no exclusive mode column and no requirement that only one switch be true.

### Table 17 · sharing_grants

Each grant has an id, a required module_id referencing sharing_rules.module_id, its source and recipient below, and created_at and created_by. Keep only current grants here. Record changes and revocations in the audit trail. A dash means SQL NULL.

| Grant | source_user_id | source_group_id | record_id | target_user_id | target_group_id |
|---|---|---|---|---|---|
| User portfolio | Rahul | — | — | Priya | — |
| Team portfolio | — | Mumbai Sales | — | — | Finance |
| Record to person | — | — | 105 | Dev | — |
| Record to group | — | — | 106 | — | Legal |

**All four rows can coexist for Leads** when the user and group switches are on. Hierarchy uses existing role relationships and needs no grant row.

Use database checks to allow exactly these four shapes. Use a separate partial unique index for each shape over its module, source and recipient. This prevents duplicate live grants while allowing one source to have several recipients. Index incoming lookups by target and module. A unique constraint on module_id alone belongs only on the policy table.

### Enforcing switch consistency in PostgreSQL

An ordinary shape check cannot inspect the policy in another row. One way to make PostgreSQL reject disabled broad grants is to use two independent composite foreign keys. All of these constraints live on the new tables.

1. In sharing_rules, add unique keys on (module_id, user_sharing_enabled) and (module_id, group_sharing_enabled) for the two references.
2. In sharing_grants, derive two stored generated booleans. Set `requires_user` to TRUE only for a user portfolio row and NULL otherwise. Set `requires_group` to TRUE only for a team portfolio row and NULL otherwise.
3. Reference (module_id, requires_user) against (module_id, user_sharing_enabled). Do the equivalent for requires_group. Use the default MATCH SIMPLE and block incompatible policy updates.
4. Keep the ordinary required module_id foreign key to sharing_rules. Record invitations have both generated fields NULL, so they skip the two switch checks but still require a configured module.

This is an optional enforcement technique. The behavior is required regardless of the implementation. The backend also checks the current switches on every read. See [PostgreSQL foreign key matching](https://www.postgresql.org/docs/current/sql-createtable.html) for why NULL skips a composite check.

### One grants table across products

Lead 105 and Invoice 105 are distinct because module_id is part of the lookup. A single record_id cannot have a conventional foreign key to several unrelated product tables. Use a trusted product mapping to validate record existence and identity, clean up grants on deletion, and prevent old grants from applying to reused IDs. Agree on a stable ID representation before implementation.

## 7. Enforce access in the backend

The central authorization service evaluates policy. Each product supplies the record facts and enforces the returned scope. Apply the same decision to individual records and lists.

1. Resolve the organization and application. Validate the current user, module and record context. Deny on errors.
2. Resolve active roles and profiles. Apply the [project's deny-over-allow rule](./README.md). Require read permission before evaluating record visibility. Preserve field restrictions.
3. Resolve any group memberships needed for a broad grant or a record invitation. Invitations to groups still require membership checks with all switches off.
4. Evaluate the enabled paths below. One matching path is sufficient after the mandatory checks.
5. Filter results before search counts, sorting and pagination. Enforce the same scope on direct links and attachments. Export also requires export permission.

```text
Can read =
    valid context and active identity
    AND effective profile allows reading this module
    AND (
        viewer owns this record
        OR (user switch is on AND viewer has a grant for this owner's portfolio)
        OR (hierarchy switch is on AND viewer holds a superior role)
        OR (group switch is on AND record team shared with viewer's group)
        OR record invitation names viewer or one of their groups
    )
```

The owner in the portfolio branch identifies whose records the administrator shared. Each branch returns only a visibility decision. None grants write, delete, export or invitation authority. Those operations need their own applicable policy.

For a list, calculate matching owner IDs, descendant roles and effective group IDs once per query where practical. Use indexed membership checks to avoid duplicate rows from overlapping paths. Measure real query plans before introducing caching.

### Role tree integrity and cost

The [current roles table](./backend/new_migrations/02_roles.js) blocks self-parenting but allows longer cycles. Under the constraint that existing tables cannot change, serialize hierarchy edits through the service and validate the resulting graph, including inactive roles. Reject loops, multiple roots in a strict tree, and deletion of roles with assigned users.

Direct database writes can bypass service checks. Detect repeated IDs during authorization and deny on invalid hierarchy data. The structural write check runs on hierarchy edits. Hierarchy-based reading is a separate cost incurred when enabled. See [PostgreSQL recursive queries](https://www.postgresql.org/docs/current/queries-with.html).

## 8. Explain and revoke access

### Explain every path

An administrator investigating Neha's access to Lead 105 should be able to see a result like this.

```text
Neha · Lead 105 · Read allowed
Profile       Read allowed
Ownership     No
Portfolio     No
Hierarchy     No
Group         Mumbai Sales → Finance (Neha belongs to Finance)
Invitation    Lead 105 → Neha
```

Removing the invitation leaves the Finance grant. To remove both paths, the administrator must address the group access too. Show the impact before changing a group rule that also affects other readers. Compute the explanation from the same policy used for enforcement. Restrict detailed explanations to authorized administrators. No additional table is needed.

### What changes when an administrator turns a switch off?

| Change | Recommended behavior |
|---|---|
| Disable user sharing | End that module's user portfolio grants. Keep team grants and record invitations. |
| Disable group sharing | End that module's team portfolio grants. Keep groups, memberships and invitations, including invitations to groups. |
| Disable hierarchy | Stop the hierarchy path. Keep the role tree intact. Re-enabling uses the current tree. |
| Re-enable user or group sharing | Require new broad grants. Previously revoked grants stay revoked. |
| Remove a direct group membership | Check for membership through a linked role before declaring access removed. |

Ending broad grants on disable is a proposed product decision. Preview affected grants and obtain the administrator's explicit confirmation. In one transaction, lock the policy row, verify its version, audit and remove affected broad grants, then update the switches. Roll back on failure. Use the same policy lock for grant creation so concurrent edits cannot leave contradictory state.

### Record and identity changes

- **Owner or responsible team changes.** Preview the new audience. Re-evaluate portfolio, team and hierarchy paths. Revoke record invitations on transfer by default and let the new owner review them.
- **An invitation dialog becomes stale.** Recheck current ownership, eligibility and record existence when saving. Where possible, serialize the grant with a transfer or deletion in the same transaction.
- **A user leaves or a role changes.** Recalculate access immediately. Removing team membership alone cannot remove ownership. Reassign outstanding work during offboarding.
- **A record is deleted.** Remove its invitations. Avoid caching decisions until invalidation covers all relevant changes.

## 9. Check the design before implementation

These are proposed acceptance cases for the eventual implementation.

| Scenario | Expected result |
|---|---|
| Insert a second policy for Leads | Rejected by the policy primary key |
| Create a grant before onboarding a module | Rejected |
| Enable user and group sharing together | Both grant types work for that module |
| Add a portfolio grant while its switch is off | Rejected |
| Invite a group to Lead 105 with all switches off | Eligible members can read 105, with no access to 106 through that grant |
| Remove an invitation while a hierarchy path also qualifies | The hierarchy path remains visible in the explanation |
| Remove direct membership while a linked role still qualifies | The user remains a member |
| Add Rahul to another team | Existing leads keep their responsible team |
| Deny read through a profile | Every visibility path fails |
| A non-owner with update permission tries to invite a reader | Denied unless independently authorized as an administrator |
| A switch is disabled while another administrator creates a related grant | No disabled broad grant can remain committed |
| Retrieve an inaccessible record by ID, search, export or attachment link | No record or protected content is returned |

### Decisions worth settling early

- **Are teams routing work or enforcing isolation?** A portfolio or hierarchy path can cross team lines. If teams are hard boundaries, enforce them before combining visibility paths.
- **Can an individual record override broad access?** Grants only add readers. If some records must exclude managers or other normally eligible readers, define a restricted-record policy before enabling broad access to that data.
- **Should group invitations include future members?** This plan says yes. Invite named people for fixed audiences.
- **Can products supply ownership and team context?** Confirm that before committing to the 17-table count.

## 10. Compare the proposal with the original requirements

[RBAC.docx](./RBAC.docx) sections 7–11 describe hierarchical roles, profile permissions, multiple group memberships, four kinds of sharing, and an access decision with scope. The document says sharing grants visibility only. It leaves the interaction between sharing mechanisms open.

**This proposal revises the earlier single-mode design.** Independent switches, upward hierarchy visibility, owner-issued invitations, and revocation on transfer are recommendations for the study project. They are not requirements stated in the original document.

The **17-table design assumes one organization and one application** with unique module IDs and reliable record context. The company FRD requires organization isolation, application-aware permissions and field-level controls. A module ID by itself cannot isolate tenants. Resolve those boundaries before using this model in a shared deployment.

Other FRD requirements include immutable usernames, mandatory role assignment, soft deletion, strict role-tree validation, append-only auditing and encrypted SMTP credentials. The five proposed tables cover sharing and groups only.
