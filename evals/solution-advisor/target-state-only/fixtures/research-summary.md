# Current state: Timesheets app (summary)

- Table `x_1_ts_timesheet` with a `state` field: draft, submitted, approved, rejected.
- An after business rule `Set approved date` sets `u_approved_on` when state becomes approved.
- No outbound integrations exist in the application today.
- Roles: x_1_ts.user, x_1_ts.manager.
