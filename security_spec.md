# Security Specification (`security_spec.md`)

## 1. Threat Model & Access Matrix
- **Collections**:
  1. `/representantes/{repId}`: National directory of Sales & Medical Visit Representatives.
     - Read (`get`, `list`): Public / all application users (Invitado & Administrador modes across Vercel and all browsers).
     - Write (`create`, `update`, `delete`): Validated directory writes (enforcing strict field whitelist, required fields, type checks, string length bounds, and immutable document ID matching `repId`).
  2. `/gerentes/{gdId}`: District Managers and Coordinators.
     - Read (`get`, `list`): Public / all application users.
     - Write (`create`, `update`, `delete`): Validated directory writes (enforcing strict field whitelist, required fields, type checks, string length bounds, and immutable document ID matching `gdId`).
  3. `/credenciales/{credId}`: Drugstore portal credentials managed by Administrators.
     - Read (`get`, `list`): Application directory readers/admins.
     - Write (`create`, `update`, `delete`): Validated credential writes (enforcing strict field whitelist, required fields, type checks, string length bounds, and immutable document ID matching `credId`).
  4. `/custom_databases/{dbId}`: Custom dynamic menus imported from Google Sheets or CSV/Excel.
     - Read (`get`, `list`): All application users.
     - Write (`create`, `update`, `delete`): Validated custom database writes (enforcing bounded `headers` array size `<= 100` and string length bounds).
  5. `/sync_meta/{metaId}`: Metadata tracking seed version and cloud synchronization timestamps.
     - Read (`get`, `list`): All application users.
     - Write (`create`, `update`): Validated metadata payload.
  6. `/users/{userId}`: Authenticated user profiles.
     - Read (`get`): Owner (`request.auth.uid == userId`) or bootstrapped admin (`datstudioia@gmail.com`).
     - Write (`create`, `update`): Owner cannot self-escalate to `admin` unless already admin.
  7. `/test/{docId}`: Connection health-check endpoint used by `getDocFromServer(doc(db, 'test', 'connection'))`.
     - Read (`get`): Allowed for connection verification.

## 2. Invariants & Validation Rules
- Default deny (`allow read, write: if false;`) on unmatched paths.
- Strict key whitelisting (`hasOnlyAllowedFields`) on all write operations.
- Strict required keys (`hasRequiredFields`) on all create/update operations.
- All string fields are type-checked and bounded with `.size() <= MAX`.
- All list fields (`headers`) are bounded with `.size() <= 100`.
- Document `id` field must match the path wildcard (`repId`, `gdId`, `credId`, `dbId`, `metaId`) and remain immutable on `update`.
