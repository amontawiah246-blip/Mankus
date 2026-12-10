# Mumku Firestore Security Specification

## 1. Data Invariants
1. Every `FarmSite`, `PlantSpecimen`, `CareLogEntry`, `HorticultureNote`, `DiagnosticRecord`, and `NurseryPlacement` document must contain `ownerId == request.auth.uid` and `request.auth.token.email_verified == true`.
2. Child records (`specimens`, `careLogs`, `horticultureNotes`, `diagnostics`, `nurseryPlacements`) cannot be created without referencing an existing `FarmSite` in `/farms/{farmId}` owned by the same `request.auth.uid`.
3. `ownerId` and `createdAt` are immutable after creation; `createdAt` and `updatedAt` must equal `request.time`.
4. All document IDs (`farmId`, `specimenId`, `logId`, `noteId`, `diagnosticId`, `placementId`) must match `^[a-zA-Z0-9_\\-]+$` with length `1..128`.
5. Every string and array field has strict upper-bound `.size()` enforcement and `keys().hasAll(...) && keys().hasOnly(...)` shadow-field rejection.
6. Every `allow list` rule explicitly enforces `resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Attack Vectors Tested
1. **Identity Spoofing on Create**: Creating `/farms/f1` with `ownerId: "victim-uid"` -> Rejected by `data.ownerId == request.auth.uid`.
2. **Unverified Email Bypass**: Attempting write with `email_verified: false` -> Rejected by `isSignedIn()`.
3. **Shadow / Ghost Field Injection**: Adding `isAdmin: true` to `/specimens/s1` -> Rejected by `keys().hasOnly(...)`.
4. **Orphaned Child Record**: Creating `/specimens/s1` pointing to non-existent `farmId: "fake"` -> Rejected by `ownsFarm(incoming().farmId)`.
5. **Cross-Tenant Farm Hijack**: Creating `/careLogs/c1` referencing another user's `farmId` -> Rejected by `ownsFarm(incoming().farmId)`.
6. **ID Poisoning**: Creating `/farms/../../etc/passwd` or 1.5KB ID -> Rejected by `isValidId(farmId)`.
7. **Timestamp Forgery**: Passing backdated client timestamp for `createdAt` -> Rejected by `incoming().createdAt == request.time`.
8. **Immutable Field Tampering**: Updating `ownerId` or `createdAt` on an existing farm -> Rejected by `incoming().ownerId == existing().ownerId` and `affectedKeys().hasOnly(...)`.
9. **Blanket Collection Scraping**: Running `list` on `/specimens` without `where('ownerId', '==', uid)` -> Rejected by `resource.data.ownerId == request.auth.uid`.
10. **Array Exhaustion**: Sending 500 elements in `zones` array -> Rejected by `data.zones.size() <= 30`.
11. **Oversized String Exhaustion**: Sending 500KB string in `careNotes` -> Rejected by `data.careNotes.size() <= 1000`.
12. **Type Poisoning on Update**: Updating `completed` on `careLogs` with a string `"yes"` instead of boolean -> Rejected by `isValidCareLog(incoming())`.
