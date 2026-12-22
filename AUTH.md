# Accounts and roles

Run `npm ci` and `npm start` with MongoDB available. `CONNECTION_STRING` selects the database (default: `mongodb://localhost:27017/SmartTute`). Accounts, hashed session tokens, and login rate counters are stored in MongoDB.

## Email verification and password resets

Agraa creates one-hour, single-use verification and password-reset links. Token values are stored only as SHA-256 hashes. Configure delivery with `APP_ORIGIN`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`. Without SMTP, links are written to the local development console only; production never logs reset or verification links.

The System Administration page and `/api/admin/system-status` are restricted to accounts with the `admin` role. It reports aggregate operational counts and process health, never user directories or credentials.

- `/auth/?mode=register`: create a student account. Public registration cannot assign roles.
- `/auth/?mode=login`: sign in with email and password.
- `/auth/?mode=profile`: edit your name and profile picture. An initials avatar is used until a photo is uploaded.
- `/admin/`: admins can find a registered account by exact email, promote it to teacher, or return it to student. This does not change paid card access.

## First administrator

Register your own account, then run this command on the server against the same database:

```sh
npm run make-admin -- your-account@example.com
```

This command only upgrades an existing account; it does not create a default password. Admins cannot create other admins through the public API. Keep database and server access restricted.

## Deployment

Set `NODE_ENV=production` and `APP_ORIGIN=https://your-smarttute-domain.example` in production. Serve through HTTPS: production session cookies are Secure, HTTP-only, and SameSite=Lax. All state-changing browser requests must have an Origin matching APP_ORIGIN; API integrations must send the configured Origin too. If using a reverse proxy, set APP_ORIGIN to the public HTTPS origin. Rate limiting uses MongoDB and the connection's IP; it does not trust user-supplied forwarding headers. Behind a proxy, its IP shares the 100-attempt/15-minute limit. Per-email limits are 15 attempts/15 minutes. Adjust proxy trust only for infrastructure you control.

Sessions last seven days and are invalidated on sign-out. Passwords are hashed with salted scrypt. Roles are loaded from the database on every request, so promotions/demotions apply immediately. Teacher tools and management APIs require a teacher or admin; the admin API requires an admin. Class links and class-code entry are public. Guests enter their name and receive an HTTP-only, seven-day guest cookie; the server assigns their participant ID and ignores supplied IDs. Signed-in users join automatically with their profile name, without a name prompt. Attendance and chat use the account or guest-cookie identity, and participant lists are hidden from students and guests.

Students have access to the dashboard, profile and Live Class; a specific class or session link remains accessible for joining. Teachers currently share access to the teacher workspace and its learning resources. Existing resources do not record an owner, so per-teacher ownership and migration are not implemented. Paid-card enforcement is not implemented.

## Tests

Start a local MongoDB on port 27017, then run:

```sh
npm run test:auth
```

Tests create and drop their own `SmartTute_auth_test_<pid>` database on localhost. They never use the deployment's CONNECTION_STRING.

## Shared appearance and page access

`public/theme.css` is the shared Live Class token source (Inter font, blue/purple accents, slate text, surfaces, borders, radii and dark-mode colours). Classroom tools import it through `style.css`; landing and account pages use the same tokens. The landing and account theme buttons persist the same `smarttute_theme` setting as Live Class.

`services/pageAccess.js` centralizes page permissions and supplies the allowed navigation sections through `/api/auth/me`. Tute Lab/Library, Class Organizer/Library, Session Scheduler/Dashboard, Schedules and Live Chatbox require a teacher or admin; account management is admin-only. Students can use their dashboard and profile. Anonymous visitors may join Live Class without signing in. Navigation filtering supplements server/API authorization.

The sidebar uses navigation from `/api/auth/me`. Students see Home, Dashboard, Live Class and Your profile; teachers additionally see workspace links, and admins see Manage accounts. Guests see Home, Sign up and Sign in. The sidebar uses a modal dialog for keyboard focus management, Escape-to-close and a mobile bottom-sheet layout.
