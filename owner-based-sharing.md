# Groups and record sharing

[Quick guide](./owner-based-sharing-summary.md) · [Schema](#5-the-five-sharing-tables) · [Request execution](#7-how-the-backend-decides) · [Revocation](#8-what-changes-after-access-is-granted)

## 1. Start with a decision

Neha works in Finance. She can open the Leads page. When she searches for a customer, should she see every lead, just the ones her team reviews, or one lead a salesperson sent her?

Two different decisions are involved.

1. **Capability.** Is Neha allowed to read the Leads module at all? Her role and profiles answer this.
2. **Record scope.** Which leads is she allowed to read? Ownership, hierarchy, group rules and invitations answer this.

If the first check fails, deny the request. If it passes but no records qualify, return an empty list. If Neha requests one particular lead by ID, apply the same scope to that lead.

**Recommended design for this project:** Give each participating module one configuration with three independent switches. Keep single-record invitations available in every configuration. All sharing paths expand read visibility only.

### What exists and what is proposed

| Status | What it covers |
|---|---|
| Migrations 01–11 | Users, roles, profiles, their permissions, modules, settings, sessions, audit logs and OTP tokens. Each user references one role. |
| Migrations 12–16 | Group, membership, rule and grant storage. The backend decisions and workflows below are proposed implementation guidance. |
| Supplied by the business application | A trustworthy way to identify the module, record, current owner and, where relevant, its responsible team. Leads are an example business table. |

**11 core tables + 5 group and sharing tables = 16 framework tables.** The design assumes one organization and one application per deployment.

## 2. Understand the pieces

### Users, roles and profiles

A **user** is the person or service making a request. A **role** is one position in a hierarchy. A **profile** is a reusable collection of permissions. A **permission** identifies an action on a module, such as reading leads or exporting reports.

| User | One role | Profiles attached to that role | Groups |
|---|---|---|---|
| Rahul | Sales Executive | Employee, Sales | Mumbai Sales, Delhi Sales |
| Amit | Sales Executive | Employee, Sales | Mumbai Sales |
| Sneha | Sales Manager | Employee, Sales, Reporting | Mumbai Sales |
| Neha | Accountant | Employee, Finance, Reporting | Finance |

Rahul and Amit can perform the same actions but work on different records. Sneha and Neha can reuse the Reporting profile without sharing a role. Giving the Sales Manager role another profile affects **every** Sales Manager. Changing Reporting affects every role using it.

The existing schema connects these facts as follows.

```text
users.role_id → roles.id
                  └─ role_profiles → profiles
                                        └─ profile_permissions → permissions → modules
```

The [users migration](./backend/new_migrations/01_users.js) requires a role ID. The [roles migration](./backend/new_migrations/02_roles.js) adds the foreign key after both tables exist and blocks deletion of assigned roles. The database enforces one existing role per user. The backend still needs to check that the role is active.

The [role_profiles table](./backend/new_migrations/04_role_profiles.js) lets one role use many profiles. The [permissions table](./backend/new_migrations/06_permissions.js) supports create, read, update, delete and export. No additional action is required for sharing.

### How profiles combine

Consider an active role with two active profiles. Evaluate their entries for the **same module and action**. Ignore inactive profiles. An inactive user, role, module or requested permission fails the check.

| Profile A | Profile B | Result for reading Leads |
|---|---|---|
| Allow | No entry | Allow |
| Allow | Allow | Allow |
| Allow | Deny | Deny |
| No entry | No entry | Deny |

The [profile permissions migration](./backend/new_migrations/07_profile_permissions.js) defaults an inserted row to deny. A missing row has no opinion. Inserting a deny for every unchecked box could unintentionally cancel another profile's allow. A senior role gets its own assigned profiles. The hierarchy does not copy a subordinate's permissions.

### Groups and membership

A **group** is a named set of people. It can represent a department, region or temporary project. A person can join several groups even though they hold only one role. The department text field cannot express these relationships.

Suppose Product Launch needs every Sales Executive, plus Sneha and Neha. An administrator makes three assignments.

| Stored in | Group | Included through |
|---|---|---|
| `group_roles` | Product Launch | Sales Executive |
| `user_groups` | Product Launch | Sneha |
| `user_groups` | Product Launch | Neha |

The group includes Rahul, Amit, Sneha and Neha. A newly hired Sales Executive joins automatically. Adding Neha directly leaves her role as Accountant. The link works in one direction only.

**Effective groups = direct memberships ∪ groups linked to the user's exact role.** Use active groups and an active role. Deduplicate overlaps. A manager does not join a group merely because the linked role is below them. A group can include several roles by having several links.

If Rahul gets promoted, he stops qualifying through Sales Executive. He retains his direct memberships. Removing a direct membership has no effect on access if another valid membership path remains.

### Ownership, creation and team assignment

An administrator imports a lead. Rahul handles it for Mumbai Sales. Three facts answer three different questions.

| Fact | Example | What it controls |
|---|---|---|
| `created_by` | Import administrator | Historical attribution only |
| `owner_id` | Rahul | Ownership, whose portfolio includes the lead, and the starting role for hierarchy checks |
| `responsible_group_id` | Mumbai Sales | Which source team's grant can match |

These names describe inputs. A product can map its own fields to them without altering the 11 framework tables. Resolve them from trusted storage, never from a caller's claim about who owns a record.

**Why the responsible team matters.** Rahul works in Mumbai and Delhi. If Finance should see only Mumbai work, looking up Rahul's memberships tells us too much. His Mumbai and Delhi leads would both qualify. Matching each lead's responsible team preserves the distinction.

For a product with only personal records, omit the responsible team and keep broad group sharing off. An individual record can still be sent to a group. If the module supports team assignment but a particular record has no team, no source-team rule matches it. Never fall back to every group its owner belongs to.

## 3. Configure sharing

A **sharing rule** is the module's configuration. A **grant** is a specific relationship that adds readers. These are separate because a module needs one configuration but may have hundreds of relationships.

### Three switches

| Switch | What it enables | Does turning it on immediately add readers? |
|---|---|---|
| `user_sharing_enabled` | One user's owned records can be shared with another user | No. A matching portfolio grant is required. |
| `role_hierarchy_enabled` | A superior role can read subordinate roles' records | Yes, if eligible users already occupy those roles. |
| `group_sharing_enabled` | Records assigned to one team can be shared with another | No. A matching team grant is required. |

All default to false. An authorized administrator creates one policy row for each participating module. All switches off means the owner and explicitly invited readers can qualify. A missing policy is different. The sharing service cannot issue grants or authorize a shareable record until onboarding is complete. Modules outside this mechanism retain their own access rules.

| Example module | User | Hierarchy | Group | Single-record invitations |
|---|:---:|:---:|:---:|:---:|
| Leads | On | On | On | Available |
| Invoices | Off | On | On | Available |
| Projects | On | Off | On | Available |
| Personal tasks | Off | Off | Off | Available |

The switches can operate together. A supervisor, a billing team and a colleague covering leave can each see different sets of leads at the same time.

### User to user

A grant from Rahul to Priya in Leads includes Rahul's current and future owned leads until revoked. It spans all his teams. It excludes records Rahul can see only because someone shared them with him. If Priya's portfolio is shared with Dev, Dev does not inherit Rahul's records. Sharing is directional and does not chain.

### Role to role

Here “role to role” means upward visibility along the role tree. Read the diagram from a senior role down to its descendants.

```text
Director
├── Sales Manager
│   └── Sales Executive
└── Finance Manager
    └── Accountant
```

With hierarchy enabled, Sneha qualifies for the Sales Executives' leads. She cannot read another Sales Manager's leads through this path. The Director can qualify across both branches. Stop traversal at an inactive role. No grant row is needed for a parent and child.

The technical question is whether the viewer's role is a **strict ancestor** of the owner's role. Start at the owner's parent and walk upward. A role is never its own ancestor.

Two city managers holding Sales Manager both qualify for all Sales Executives. For “my direct reports only”, use the individual reporting relationship in `users.reports_to_user_id` under a separate policy. A role tree cannot distinguish managers who share a role. Arbitrary links between unrelated roles are outside this interpretation of role sharing.

### Group to group

Mumbai Sales → Finance for Leads means the record is assigned to active Mumbai Sales and the viewer belongs to active Finance. The source is a property of the **record**. The recipient group is a property of the **reader**.

It does not grant the reverse direction. Members of Mumbai Sales do not automatically see each other's work. Use Mumbai Sales → Mumbai Sales if the whole team should see every lead assigned to that team.

### One record to a user or group

A grant for Lead 105 names a user or a group. It never covers Lead 106 or Invoice 105. It works even with all switches off because matching one specific record is independent of the broad relationships.

A group invitation follows membership changes. To share with a fixed list of people, invite those people individually. A record grant can add a reader. It cannot exclude a reader who already qualifies through another path.

## 4. Who can read each lead?

The following example runs through the rest of the guide. All three switches are enabled for Leads. All six people have effective read permission. No other grants apply.

| Lead | Current owner | Responsible team |
|---|---|---|
| 105 | Rahul | Mumbai Sales |
| 106 | Rahul | Delhi Sales |
| 107 | Amit | Mumbai Sales |

Rahul and Amit are Sales Executives. Sneha is a Sales Manager. Priya, Neha and Dev hold roles outside the Sales branch. Neha belongs to Finance through its link to Accountant. Priya and Dev have no Finance membership.

An administrator grants Rahul's portfolio to Priya and Mumbai Sales records to Finance. Rahul individually invites Neha and Dev to Lead 105.

| Reader | 105 | 106 | 107 | Explanation |
|---|:---:|:---:|:---:|---|
| Rahul | Yes | Yes | — | Owns 105 and 106 |
| Amit | — | — | Yes | Owns 107. Peer status adds nothing. |
| Sneha | Yes | Yes | Yes | Her role is above both owners' roles. |
| Priya | Yes | Yes | — | Rahul's portfolio includes both cities. |
| Neha | Yes | — | Yes | Both Mumbai records, plus a direct invitation to 105. |
| Dev | Yes | — | — | Only the invitation to 105. |

**Why does Neha see 105 twice in the explanation but once in search results?** Two paths can prove the same yes/no decision. The list starts from the lead and checks whether any path exists. It should never produce a copy of the lead for each grant.

## 5. The five sharing tables

The [new migrations](./backend/new_migrations/) define these tables in dependency order. Roll them back in reverse order.

| Order | Table | What one row means |
|---|---|---|
| 12 | [groups](./backend/new_migrations/12_groups.js) | One named team |
| 13 | [user_groups](./backend/new_migrations/13_user_groups.js) | One direct member of a team |
| 14 | [group_roles](./backend/new_migrations/14_group_roles.js) | Include all users holding one selected role |
| 15 | [sharing_rules](./backend/new_migrations/15_sharing_rules.js) | One module's configuration |
| 16 | [sharing_grants](./backend/new_migrations/16_sharing_grants.js) | One relationship or one invitation |

`group_roles` makes a role's members part of a group. It does not assign a role to a user. The last two tables are separate because each module has one configuration but can have many grants.

### Groups and memberships

Use the same bigint identifiers as the referenced tables. A primary key prevents duplicate identities. A foreign key requires the referenced row to exist.

| Table | Required fields | Constraints and additional fields |
|---|---|---|
| `groups` | id, code, name, is_active, version, created_at | Primary key id, unique code. Default active and version 1. Optional description, created_by, updated_at, updated_by. |
| `user_groups` | user_id, group_id, assigned_at | Primary key (user_id, group_id). Reverse index (group_id, user_id). Optional assigned_by. |
| `group_roles` | group_id, role_id, assigned_at | Primary key (group_id, role_id). Reverse index (role_id, group_id). Optional assigned_by. |

Reference users, groups and roles through foreign keys. Preserve the assignment timestamp and actor. Deleting an actor can clear the actor reference without deleting the membership. Group and role links may be removed when their subject is deleted. Prefer deactivation and explicit review for groups that still manage records or grants. A missing group must never turn a scoped grant into a wider one.

### Sharing rules

| Column | Proposed definition |
|---|---|
| `module_id` | Primary key and foreign key to modules.id |
| `user_sharing_enabled` | Required boolean, default false |
| `role_hierarchy_enabled` | Required boolean, default false |
| `group_sharing_enabled` | Required boolean, default false |
| `created_at`, `created_by` | Creation timestamp and actor |
| `updated_at`, `updated_by` | Last change timestamp and actor |
| `version` | Required integer, initially 1, for concurrent edits |

The primary key prevents two policies for one module. It does not create missing policies. Create the policy explicitly when onboarding the module. Keep the policy row while the module participates. Disable switches through a controlled update.

### Sharing grants

Use a primary key `id`, required `module_id` referencing `sharing_rules.module_id`, five nullable columns below, and creation timestamp and actor. Store current grants only. Preserve changes in the audit trail. The table shows names for readability. Store the actual IDs. A dash means SQL NULL.

| Module | source_user_id | source_group_id | record_id | target_user_id | target_group_id |
|---|---|---|---|---|---|
| Leads | Rahul | — | — | Priya | — |
| Leads | — | Mumbai Sales | — | — | Finance |
| Leads | — | — | 105 | Neha | — |
| Leads | — | — | 105 | Dev | — |

These four rows produce the [worked example](#4-who-can-read-each-lead). The fourth supported combination, a record to a group, would put 105 in record_id and Legal in target_group_id. A grant to three individual readers uses three rows so each can be revoked independently.

Use foreign keys for all user and group references. Avoid clearing a grant's source or recipient on deletion. Remove the grant with an audit event or block the deletion pending cleanup.

### What PostgreSQL should reject

The migration enforces one source and one target. It permits matching broad types or an individual record.

```sql
CHECK (num_nonnulls(source_user_id, source_group_id, record_id) = 1),
CHECK (num_nonnulls(target_user_id, target_group_id) = 1),
CHECK (
    record_id IS NOT NULL
    OR (source_user_id IS NOT NULL AND target_user_id IS NOT NULL AND source_user_id <> target_user_id)
    OR (source_group_id IS NOT NULL AND target_group_id IS NOT NULL)
)
```

Reject redundant user-to-self grants. Keep same-group grants possible for team visibility. Use four [partial unique indexes](https://www.postgresql.org/docs/current/indexes-partial.html), one for each valid combination.

| Unique columns | Include rows where |
|---|---|
| module_id, target_user_id, source_user_id | source_user_id is present |
| module_id, target_group_id, source_group_id | source_group_id is present |
| module_id, target_user_id, record_id | record_id and target_user_id are present |
| module_id, target_group_id, record_id | record_id and target_group_id are present |

### What happens with a million documents?

- One team grant can cover a million documents assigned to that team. The database stores one relationship. The document table supplies the team on each row.
- A million documents individually shared with one user require a million grants. Sharing each separately with ten users requires ten million. A group invitation can reduce that to one per document if the audience is genuinely the same, including future members.
- The unique indexes start with module and recipient so a list can seek to that reader's grants. A separate partial index on (module_id, record_id) supports finding or revoking all invitations for one document. See [PostgreSQL multicolumn indexes](https://www.postgresql.org/docs/current/indexes-multicolumn.html).
- Keep only current grants here. Audit revoked grants separately. Use cursor pagination and index the product's owner and team columns with the sort key. For sparse access, compare a query starting from matching grants with one starting from documents. A broad OR filter over millions of documents can still be expensive.
- Measure point reads, first and later pages, and revocation with realistic audience sizes using `EXPLAIN (ANALYZE, BUFFERS)` on representative read queries. Indexes cannot make returning a million results cheap.

### Switch consistency

A valid row shape can still conflict with a disabled switch. The migrations use two composite foreign keys to reject incompatible grants even if an application misses a check.

1. Give sharing_rules unique keys on (module_id, user_sharing_enabled) and (module_id, group_sharing_enabled).
2. In sharing_grants, derive a stored boolean `requires_user` that is true when source_user_id is present and NULL otherwise. Define `requires_group` analogously for source_group_id.
3. Reference (module_id, requires_user) against the corresponding user switch key and repeat for groups. Use ordinary non-cascading updates.
4. Retain the separate required module_id foreign key. Record invitations have NULL for both generated values. Under [PostgreSQL MATCH SIMPLE](https://www.postgresql.org/docs/current/sql-createtable.html) they skip the two switch checks but must still reference a configured policy.

A switch cannot be disabled while matching broad grants exist. Remove them in the same transaction before updating the switch. Record invitations survive. Hierarchy uses the role tree directly.

### How one table handles many modules

The schema identifies a record by (module_id, record_id) and uses bigint record IDs. Lead 105 and Invoice 105 are distinct.

A single ordinary foreign key cannot point to a different business table for each module. Resolve the product resource through a trusted module mapping. Validate existence and ownership on writes, remove invitations on deletion and prevent identifier reuse from reviving old grants. A generic record ID alone cannot enforce that relationship.

## 6. How a grant is created

### Administrative setup

1. Register the participating business module in the authorization service and create its policy with all switches off. Supply its authoritative record mapping.
2. Create groups and direct or role-based memberships. Preview the effective members. An entire role may include people outside one branch.
3. Give the correct profiles read access. Verify explicit denials before diagnosing sharing.
4. Enable the necessary switches. Preview the hierarchy audience before enabling it.
5. Create broad grants. A user or team grant covers existing and future matching records until revoked. The baseline has no expiry. Arrange explicit revocation for temporary coverage.

Only an administrator authorized to manage the relevant configuration may change policies, memberships or broad grants. Use a trusted backend authorization decision. A job title, membership in a group named Admin, or permission to update a lead is insufficient. Deny the operation if administrative authority cannot be established.

### Rahul invites Neha to Lead 105

The proposed owner policy allows an active current owner with effective read access to invite an eligible person or group to one record. There is no new `share` entry in permissions. Recipients cannot reshare a record they merely received.

1. Rahul opens **Manage access** on Lead 105. He sees the existing audience and chooses Neha.
2. The client submits the module, record and recipient identifiers. The backend obtains Rahul's identity from the authenticated session.
3. Resolve the configured policy and read the current lead from trusted storage. Verify the deployment context, active status, effective read permission and current ownership. Validate the recipient in the same context. Reject a direct invitation to an ineligible user. For a group, check that the group is active and enforce each member's permissions when they read.
4. Recheck ownership within the write transaction. Where the record and grants share a database, coordinate the record lock with transfers and deletion. Use a consistent lock order. A stale dialog must not let a former owner recreate grants.
5. Insert the record-to-user row with Rahul as creator and record the audit event. A repeated invitation can report that the grant already exists. It must not create duplicates.
6. On Neha's next request, resolve access again. The invitation supplies one path. It cannot override a subsequent profile denial.

With separate product and authorization databases, one local transaction cannot protect both. Agree on version checks, revocation and failure handling before connecting such a product. The study example assumes one transaction boundary.

## 7. How the backend decides

The framework supplies one authorization decision for all products. The product maps its records into that decision and enforces the returned scope on the server. Apply the same rules whether a request comes from the UI, an API client or a background operation.

### Read a single record

1. Resolve the trusted organization and application context. Check the viewer's active status, role, module and policy. Fail closed on missing required context or evaluation errors.
2. Resolve the active profiles attached to that role. For the active module's read permission, require at least one allow and no explicit deny. Preserve any stricter field or tenant restrictions.
3. Resolve active group memberships and, when enabled, descendant roles. Even with broad group sharing off, group invitations still need membership resolution.
4. Apply the record scope below. Return a permitted record only if at least one path matches.
5. Apply field restrictions before returning data. For an unauthorized ID, follow the product's consistent denial or missing-record behavior without revealing protected content.

```text
can_read =
    valid_context_and_identity
    AND profile_allows_read
    AND mandatory_boundaries_pass
    AND (
        viewer_is_owner
        OR (user_switch AND matching_owner_to_viewer_grant)
        OR (hierarchy_switch AND owner_role_is_below_viewer_role)
        OR (group_switch AND matching_team_to_group_grant)
        OR matching_record_to_viewer_invitation
        OR matching_record_to_group_invitation
    )
```

### Trace Neha's request

Neha requests Lead 105. Her Accountant role has an active profile that allows Leads.read. Her effective groups include Finance. The stored record says Rahul owns 105 for Mumbai Sales.

| Check | Result |
|---|---|
| Is Neha the owner? | No |
| Does she have Rahul's portfolio? | No. Priya does. |
| Is Accountant above Sales Executive? | No |
| Does Mumbai Sales share with Finance? | Yes |
| Was Neha individually invited to 105? | Yes |

The result is **allow**, with two reasons. Run the same decision for 106 and neither reason matches. For 107 the team rule alone matches. Neha's list contains **105 and 107**, each once.

### Execute a list query

The example assumes the mandatory context and profile checks passed and a product supplies the leads table. Bind a bounded page size and the last seen ID. Omit the cursor condition for the first page.

Bind the viewer ID and the module ID on the server. Resolve the viewer's active role ID and strict descendant role IDs from the same authorization context. Supply an empty bigint array when hierarchy is off. Do not accept those IDs from the caller. Read the policy and membership facts consistently with the permission decision.

```sql
WITH viewer_groups AS (
    SELECT g.id
    FROM groups g
    JOIN user_groups ug ON ug.group_id = g.id
    WHERE g.is_active AND ug.user_id = :viewer_id

    UNION

    SELECT g.id
    FROM groups g
    JOIN group_roles gr ON gr.group_id = g.id
    WHERE g.is_active AND gr.role_id = :viewer_role_id
)
SELECT l.id
FROM leads l
JOIN sharing_rules p ON p.module_id = :leads_module_id
WHERE l.id > :after_id AND (
    l.owner_id = :viewer_id
    OR (p.user_sharing_enabled AND EXISTS (
        SELECT 1 FROM sharing_grants s
        WHERE s.module_id = p.module_id AND s.target_user_id = :viewer_id
          AND s.source_user_id = l.owner_id
    ))
    OR (p.role_hierarchy_enabled AND EXISTS (
        SELECT 1 FROM users owner_user
        WHERE owner_user.id = l.owner_id
          AND owner_user.role_id = ANY(CAST(:descendant_role_ids AS bigint[]))
    ))
    OR (p.group_sharing_enabled AND EXISTS (
        SELECT 1 FROM sharing_grants s
        JOIN groups source_team ON source_team.id = s.source_group_id
        WHERE s.module_id = p.module_id AND source_team.is_active
          AND s.target_group_id IN (SELECT id FROM viewer_groups)
          AND s.source_group_id = l.responsible_group_id
    ))
    OR EXISTS (
        SELECT 1 FROM sharing_grants s
        WHERE s.module_id = p.module_id AND s.record_id = l.id
          AND (s.target_user_id = :viewer_id
               OR s.target_group_id IN (SELECT id FROM viewer_groups))
    )
)
ORDER BY l.id LIMIT :page_size
```

The query uses `UNION` to merge direct and role-derived memberships. `EXISTS` checks whether each lead has a matching path without multiplying result rows. The last branch deliberately sits outside the group and user switches. For one lead, add an ID condition with AND **outside** the parenthesized scope. The same applies to mandatory business filters. Keep the module binding fixed to the Leads resource.

For a production list, apply the authorized scope inside the query that selects permitted columns. Counts, search suggestions, related attachments and exports must not bypass it. A user with export permission still needs read access to each exported record. This follows [OWASP guidance on checking permissions on every request](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html).

### Where recursion is needed

The [current role constraint](./backend/new_migrations/02_roles.js) rejects self-parenting. It cannot catch A → B → C → A. The role tree also permits several roots unless the service enforces a single root. Serialize structural changes and validate the resulting graph, including inactive roles. Direct database writes can bypass service validation.

For a list, start at the viewer's role, follow children using the indexed parent_role_id, skip inactive branches, and exclude the starting role. Resolve descendants once for the query. Use [cycle detection](https://www.postgresql.org/docs/current/queries-with.html) and reject a decision based on a corrupt traversal. The hierarchy walk is unnecessary when the switch is off. Group membership requires exact role equality and never needs recursion.

## 8. What changes after access is granted?

### Explain before revoking

An authorized administrator should be able to inspect **every matching path**. In Neha's case, removing the direct invitation alone does not remove Finance access. Disabling a team rule affects many colleagues, so show its full audience before changing it. Use the same decision logic for enforcement and explanations. Hide sensitive membership details from unauthorized viewers.

### Proposed lifecycle

| Change | Expected effect |
|---|---|
| Remove a direct invitation | Only that path ends. The record may still be visible through a group, hierarchy or ownership. |
| Disable user sharing | Revoke that module's portfolio grants. Record invitations and other paths survive. |
| Disable group sharing | Revoke broad team grants. Keep memberships and individual record invitations to users or groups. |
| Disable hierarchy | Stop inherited visibility. Keep the underlying role tree. Re-enabling evaluates the current tree. |
| Re-enable user or group sharing | Previously revoked grants stay revoked. Add new grants deliberately. |
| Deactivate a group | Exclude it as both source and recipient. If grants are retained, reactivation can restore access. Review affected grants first. |
| Change a user's role | Recompute permissions, hierarchy and role-derived memberships. Direct groups survive. The person's own records may become visible to different superiors. |
| Transfer ownership or change a record's team | Preview the new audience, recompute broad paths and revoke record invitations by default. Let the current owner reissue them. |
| Disable a user | Deny that user's requests immediately. Review and reassign their work separately. Their existing records and grants to others do not disappear automatically. |
| Delete a record | Remove its invitations before its ID can be reused. |

Revoking broad grants on switch-off and invitations on transfer are proposed defaults. They prevent old grants from silently returning. A switch edit alone preserves single-record invitations.

Administrators should preview the change. In one transaction, [lock the policy row](https://www.postgresql.org/docs/current/explicit-locking.html) with FOR UPDATE, verify its version, audit and remove affected broad grants, update the switches and increment the version. Roll back on failure. Grant writers can use FOR SHARE on the policy before checking switches, allowing simultaneous grants without serializing all writers on an exclusive policy lock.

Log the actor, role, module, resource, prior and new values, time and outcome. The [audit table](./backend/new_migrations/10_audit_logs.js) defines storage. Its existence alone does not enforce append-only behavior. Recalculate after changes. Defer caching until revocation also invalidates cached permissions, memberships, hierarchy and grants.

## 9. Check the design before implementation

Use the three leads from [section 4](#4-who-can-read-each-lead). Start each scenario from the original data. These are expected outcomes for future implementation.

| Change or request | Expected outcome |
|---|---|
| Turn all three switches off | Rahul and Amit retain their own leads. Neha and Dev retain 105. Priya and Sneha lose their broad paths. |
| Turn group sharing off and invite Finance to 106 | Neha can read 105 and 106 through invitations. She loses 107. |
| Deny Leads.read in one of Neha's active profiles | No leads are visible to her, even if another profile allows reading. |
| Remove Neha's invitation to 105 | She still sees 105 and 107 through Finance. |
| Remove both Neha's invitation and Finance membership | She loses 105 and 107 if no other membership path remains. |
| Give Neha a direct Finance link, then remove it | Her Accountant role still qualifies her for Finance. |
| Add Rahul to a third group | His Mumbai and Delhi records retain their assigned teams. |
| Query Invoice 105 using the Leads invitation | Deny. The module does not match. |
| Attempt to invite a reader after the record was transferred | Recheck the owner and reject the stale request. |
| Concurrent grant creation and switch-off | No disabled broad grant remains committed. |
| Insert a second policy for Leads or repeat a live grant | Reject the duplicate. Other valid grants for Leads remain possible. |
| Try to read an inaccessible lead by ID, search, count or attachment URL | No protected record, content or count leaks. |

### When this design needs a stronger boundary

The proposed scope combines positive paths. If a manager must never see another city's data, check that restriction **before** combining the paths. A source-team match alone cannot limit a portfolio grant or a role hierarchy.

If a confidential lead must exclude a normally eligible manager, adding an invitation cannot achieve that. Define a mandatory restriction outside the additive sharing checks. Leaving the team empty removes only the source-team path. Do not label such a record “owner only” while other paths still apply.

