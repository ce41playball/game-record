# Security Specification & Red-Team Audit Plan

## 1. Data Invariants

1. **Ownership Isolation**: Every `Game` and `RosterPlayer` document has an immutable `ownerId` matching `request.auth.uid`. Every `PlateAppearance` subcollection document must match both `request.auth.uid` and its parent `Game` owner.
2. **Email Verification Enforcement**: All writes require `request.auth.token.email_verified == true`.
3. **Path Variable & Payload Integrity**: Document IDs (`gameId`, `paId`, `playerId`) must match `^[a-zA-Z0-9_-]+$` and `size() <= 128`. All strings have strict `.size()` bounds (`name`: 1..40, `number`: 0..10, `teamName`: 0..40, `defaultPosition` enum) and lists have strict `.size()` caps (`9` to `30` for lineups, `<= 20` for inning scores).
4. **Atomic Batch Sync**: Creating or deleting a `PlateAppearance` must occur atomically in the same `writeBatch` as updating the parent `Game` document (`getAfter(...).data.updatedAt == request.time`).
5. **Terminal State Locking**: Once a `Game` reaches `status == 'completed'`, no further updates or plate appearance writes/deletions are permitted.
6. **Temporal Integrity**: `createdAt` and `updatedAt` are validated strictly against `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Identity Spoofing**: Creating a `Game` or `RosterPlayer` with `ownerId: "other-user-uid"` instead of `request.auth.uid` -> `PERMISSION_DENIED`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` attempting `create` on `/games/{gameId}` or `/rosterPlayers/{playerId}` -> `PERMISSION_DENIED`.
3. **Ghost / Shadow Field Injection**: Creating a `Game` or `RosterPlayer` with extra field `isAdmin: true` -> `PERMISSION_DENIED` (`hasOnly` check).
4. **ID Poisoning**: Creating `/games/bad$id_with_1500_chars...` or `/rosterPlayers/bad$id` -> `PERMISSION_DENIED` (`isValidId`).
5. **Array Overflow (Denial of Wallet)**: Creating a `Game` with `awayLineup` of size 100 or `awayInningScores` of size 50 -> `PERMISSION_DENIED`.
6. **Cross-Tenant Subcollection Write**: Authenticated user B attempting to create `/games/{gameA_id}/plateAppearances/{paId}` or update `/rosterPlayers/{playerA_id}` -> `PERMISSION_DENIED`.
7. **Orphaned Subcollection Write (Sync Bypass)**: Creating a `PlateAppearance` without atomically updating parent `Game.updatedAt == request.time` -> `PERMISSION_DENIED` (`getAfter()`).
8. **Invalid Enum / Value Poisoning**: Updating `PlateAppearance` with `rbi: 99` or `result: "SLAM"`, or creating `RosterPlayer` with invalid `defaultPosition: "XYZ"` or empty `name: ""` -> `PERMISSION_DENIED`.
9. **Immutable Owner Tampering**: Updating `Game.ownerId`/`Game.createdAt` or `RosterPlayer.ownerId`/`RosterPlayer.createdAt` -> `PERMISSION_DENIED`.
10. **Terminal State Bypass**: Attempting `recordPlayUpdate` or creating a `PlateAppearance` on a `Game` where `status == 'completed'` -> `PERMISSION_DENIED`.
11. **Client-Forged Timestamp**: Creating a `Game` or `RosterPlayer` with `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
12. **Blanket List Scraping**: Running `getDocs(collection(db, 'games'))` or `getDocs(collection(db, 'rosterPlayers'))` without `where('ownerId', '==', uid)` -> `PERMISSION_DENIED` (`resource.data.ownerId == request.auth.uid` on `allow list`).
