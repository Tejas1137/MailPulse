# Database Documentation

## Foundational Models (Step 1)

1. `Role` (`roles`): Defines RBAC roles (system-wide or account-scoped).
2. `Account` (`accounts`): Tenant / customer workspace boundary.
3. `User` (`users`): Global user identity storing secure `password_hash` only.
4. `AccountMember` (`account_members`): Join table binding a `User` to an `Account` with a `Role`.
5. `Session` (`sessions`): Persistent session/refresh token metadata storing only hashed tokens.

All primary keys use UUID strings (`CHAR(36)`).
