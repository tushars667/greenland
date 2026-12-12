# Hotel Greenland Simple Staff Panel

URL after deployment:

- `/staff` — staff login + daily room/notes/expense screen
- `/staff/logs` — Yash Vardhan only

## Vercel environment variables

Use a different password for every user so audit logs identify the actual operator.

```env
STAFF_SESSION_SECRET=use-a-long-random-secret-at-least-32-characters
STAFF_PASSWORD_ROD_SINGH=
STAFF_PASSWORD_NARENDRA=
STAFF_PASSWORD_KALU=
STAFF_PASSWORD_RAJU=
STAFF_PASSWORD_KRISHAN=
STAFF_PASSWORD_YASH_VARDHAN=
```

`STAFF_SESSION_SECRET` may be omitted if the existing `ADMIN_SESSION_SECRET` is already at least 32 characters; the panel will fall back to it.

## Apply in Codespaces

```bash
unzip -o greenland-staff-simple.zip -d .
rm greenland-staff-simple.zip
npm ci
npm run build
```

If the build passes:

```bash
git add .
git commit -m "Add simple staff room management panel"
git push origin main
```

The first `/staff` request creates the staff tables automatically in the existing Neon database.

## Room behavior

- Blank tag = available
- `hr` = hourly occupied
- `night` = overnight occupied
- `CO` = checked out
- Clicking available/CO asks for Sr. No. + HR/NIGHT + Confirm
- Clicking HR/NIGHT offers Check Out
- Undo reverses the logged-in user's latest reversible change for up to 10 minutes, unless another change has already modified the same item.

## Audit behavior

Yash Vardhan is the admin account. Logs record login/logout and every room, note, expense and undo mutation with timestamp, user, before/after values, IP and browser user-agent.
