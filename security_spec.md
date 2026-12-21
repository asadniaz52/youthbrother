# Security Specification — Youth Brothers Umrah Booking PDF Generator

## 1. Data Invariants
1. All booking documents (`bookings`), flight legs (`flights`), hotels (`accommodations`), ground transport (`transportation`), pilgrim PII (`pilgrims`), and sequence counters (`app_meta`) are accessible **only** to verified administrators (`isAdmin()`).
2. Unauthenticated QR scanners may perform a single-document `get` on `booking_verification/{verificationId}` using an unpredictable high-entropy ID (`>= 16` chars). `allow list` on `booking_verification` is strictly `false` to block enumeration.
3. Sensitive PII (`passportNumber`, `visaNumber`, `dateOfBirth`, `mofaDate`, `groupHeadPhone`, `pilgrims`) is strictly forbidden inside `booking_verification/{verificationId}` via `hasOnly(...)` allowlist enforcement.
4. No document ID may exceed 128 characters or contain characters outside `^[a-zA-Z0-9_\-]+$`.
5. Every string field is strictly bounded by `.size()` matching `firebase-blueprint.json`. Every server timestamp (`createdAt`, `updatedAt`) is validated against `request.time`.

## 2. Adversarial Test Matrix (Dirty Dozen)
1. **Unauthenticated read of `/bookings`**: Denied (`isAdmin()` is false).
2. **Unauthenticated read of `/bookings/{id}/pilgrims/{pid}`**: Denied (`isAdmin()` is false).
3. **Public `list` on `/booking_verification`**: Denied (`allow list: if false`).
4. **Email spoofing (`nadeembnp@gmail.com` with `email_verified: false`)**: Denied (`email_verified == true` required).
5. **Non-admin verified Google user reading `/bookings`**: Denied (email not in admin allowlist and no `/admins/{uid}` doc).
6. **Self-promotion write to `/admins/{uid}`**: Denied (`allow write: if false`).
7. **PII injection into `/booking_verification/{verifId}` (adding `passportNumber` or `visaNumber`)**: Denied (`hasOnly` rejects extra keys).
8. **Shadow field on `/bookings` (`isSuperAdmin: true`)**: Denied (`isValidBooking` `hasOnly` rejects extra keys).
9. **Malformed voucherNumber (`YB-26-1`)**: Denied (regex `^YB-[0-9]{4}-[0-9]{4,6}$`).
10. **ID poisoning (`bookingId` > 128 chars or containing `$` / spaces)**: Denied (`isValidId`).
11. **Oversized array in `booking_verification.accommodations` (`> 20` items)**: Denied (`.size() <= 20`).
12. **Timestamp tampering (`createdAt` or `updatedAt` != `request.time`)**: Denied.

## 3. Red Team Audit Outcome
- Identity Spoofing: Protected by `email_verified == true` + `ownerUid == request.auth.uid`.
- PII Leakage: Split-collection isolation guarantees zero pilgrim PII reaches `booking_verification`.
- Enumeration: `allow list: if false` on `booking_verification` and `admins`.
- Update Gaps: Every `allow update` begins with `isValid[Entity](incoming())` and explicit `affectedKeys().hasOnly(...)`.
- Immutability: `ownerUid` and `createdAt` locked on booking updates.
