# Security Spec — Apex Karting 3D (Firestore Rules TDD)

## 1. Data Invariants
1. **Strict Ownership & PII Isolation**: Only the authenticated user (`request.auth.uid == userId`) with `email_verified == true` may read or write `/users/{userId}`, `/users/{userId}/races/{raceId}`, and `/users/{userId}/circuitRecords/{circuitId}`. Listing `/users` is forbidden.
2. **Master Gate**: Creating a race record or circuit record requires the parent `/users/{userId}` document to exist and have `ownerId == request.auth.uid`.
3. **Immutability & Monotonicity**:
   - `ownerId`, `email`, and `createdAt` cannot be modified on `/users/{userId}`.
   - `races` and `wins` can only increase or stay the same; `bestLapMs` can only improve (decrease) once set above `0`.
   - `/users/{userId}/races/{raceId}` records are permanent and cannot be updated or deleted by clients.
   - `/users/{userId}/circuitRecords/{circuitId}` can only be updated with a strictly faster `bestLapMs`.
4. **Server Timestamps**: All `createdAt` and `updatedAt` fields must equal `request.time`.
5. **Path & Field Bounds**: Every ID matches `^[a-zA-Z0-9_\-]+$`, strings have explicit `.size()` checks, and documents enforce strict `hasAll` / `hasOnly` keys.

## 2. The "Dirty Dozen" Payloads (all MUST yield `PERMISSION_DENIED`)
1. **Cross-user profile read**: User B attempts `get /users/userA`.
2. **Users collection scraping**: User B attempts `list /users`.
3. **Unverified email write**: User with `email_verified: false` attempts `create /users/userA`.
4. **Identity spoofing**: User A sends `ownerId: "userB"` creating `/users/userA`.
5. **Shadow field injection**: User A adds `"isAdmin": true` when creating `/users/userA`.
6. **Email mismatch**: User A sends `"email": "other@gmail.com"` creating `/users/userA`.
7. **Forged client timestamp**: User A sends a hardcoded past `createdAt` instead of `request.time`.
8. **Wins > Races**: User A sends `races: 2, wins: 5` updating `/users/userA`.
9. **Stat rollback / tampering**: User A lowers `races` from `5` to `0` on `/users/userA`.
10. **Orphaned race record**: User A writes `/users/userA/races/r1` without an existing `/users/userA`.
11. **Tampering with permanent race history**: User A attempts `update` or `delete` on `/users/userA/races/r1`.
12. **Slower circuit record overwrite & ID poisoning**: User A tries to replace `bestLapMs: 42000` with `99000` or injects a 200-char doc ID.
