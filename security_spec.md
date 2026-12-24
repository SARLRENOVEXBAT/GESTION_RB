# MoneyFlow Security Specification (Phase 0: Payload-First Security TDD)

## 1. Data Invariants
1. **Strict Owner Isolation (PII & Financial Privacy):** Every collection (`wallets`, `transactions`, `budgets`, `categories`, `recurring`) is nested under `/users/{userId}` and requires `request.auth.uid == userId` and `resource.data.userId == request.auth.uid`. No user can ever read, list, create, update, or delete another user's profile or financial records.
2. **Verified Identity:** All write operations require `request.auth.token.email_verified == true`.
3. **Master Gate & Referential Integrity:**
   - Every subcollection document requires the parent `/users/{userId}` document to exist (`existsAfter`).
   - Every `Transaction` and `RecurringBill` must reference an existing `walletId` under the same user (`existsAfter(/databases/$(database)/documents/users/$(userId)/wallets/$(incoming().walletId))`).
   - Transfer transactions (`type == 'transfer'`) must reference a valid `toWalletId` that exists under the same user and differs from `walletId`.
4. **Immutable Audit Fields & Server Timestamps:** `userId` and `createdAt` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on create/update.
5. **Bounded Volumetric Constraints:** Every string field enforces strict `.size()` bounds matching `firebase-blueprint.json`; amounts must be strictly positive numbers (`> 0` and `<= 1000000000`) for transactions, budgets, and recurring bills; all IDs match `^[a-zA-Z0-9_\-]+$`.
6. **Zero Shadow Fields:** Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)` and every `update` uses action-based `incoming().diff(existing()).affectedKeys().hasOnly(...)`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-User Profile Read:** User B attempts `get` on `/users/userA` (contains PII `email`). -> `PERMISSION_DENIED`.
2. **Identity Spoofing on Wallet Create:** User A creates `/users/userA/wallets/w1` with `userId: "userB"`. -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Profile:** User A creates `/users/userA` with extra ghost field `isAdmin: true`. -> `PERMISSION_DENIED`.
4. **Unverified Email Write:** User with `email_verified: false` attempts to create a wallet. -> `PERMISSION_DENIED`.
5. **Orphaned Transaction (Non-existent Wallet):** User A creates a transaction referencing `walletId: "non_existent_wallet"`. -> `PERMISSION_DENIED`.
6. **Negative/Zero Transaction Amount:** User A creates a transaction with `amount: -500`. -> `PERMISSION_DENIED`.
7. **Self-Transfer Attack:** User A creates a `transfer` transaction with `walletId == toWalletId`. -> `PERMISSION_DENIED`.
8. **Client-Forged Timestamp:** User A creates a transaction with a forged past `createdAt` instead of `request.time`. -> `PERMISSION_DENIED`.
9. **Immutable Field Tampering (`createdAt` / `userId`):** User A updates a wallet and alters `createdAt` or `userId`. -> `PERMISSION_DENIED`.
10. **ID Poisoning Attack:** User A attempts to create a wallet with a 300-character document ID containing special symbols (`../$hack`). -> `PERMISSION_DENIED`.
11. **Oversized Note DoS ("Denial of Wallet"):** User A creates a transaction with a 5,000-character `note` (exceeds `maxLength: 240`). -> `PERMISSION_DENIED`.
12. **Value Poisoning on Budget Update:** User A updates a budget's `amount` with a string `"unlimited"` instead of a positive number. -> `PERMISSION_DENIED`.
