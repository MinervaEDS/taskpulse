# Minerva Pipeline (website version)

The Minerva Pipeline dashboard as a normal website. Everyone signs in with their own account (email + password, or Google) and sees only their own board, time log, goals and reviews. Admins see everyone.

GitHub Pages can only serve files, so sign-in and data storage use **Firebase** (Google). The free plan covers this team. Everything except email alerts works on the free plan.

## What's in here

| Path | What it is |
|---|---|
| `index.html` | The dashboard. Shows sign-in / create account first. |
| `setup.html` | Admins: team roster, invitations, unlink / remove access, who can sign up, admins, email alerts, backup, import, Sheet exports. |
| `account.html` | Everyone: change name, email, password, photo; delete account. |
| `check.html` | Tests that the security rules work (see "Check access"). |
| `js/firebase-config.js` | **The file you edit**: Firebase settings and the starting admin email(s). |
| `firestore.rules` | Who can read/write what. Pasted into Firebase. |
| `js/backend.js` | Sign-in screens and the connection to Firebase. |
| `js/app.js` | The dashboard (same as the claude.ai version, plus the website changes listed below). |
| `js/setup.js`, `js/account.js` | The Setup and Account pages. |
| `js/vendor/` | Firebase SDK v13.5.1, included so nothing loads from a CDN. |

## Setup (about 15 minutes, all in the browser)

1. **Create a Firebase project**: https://console.firebase.google.com → *Add project* (skip Google Analytics).
2. **Add a web app**: gear icon → *Project settings* → *General* → *Your apps* → `</>`. Copy the `firebaseConfig` values into `js/firebase-config.js`, and put your email in `adminEmails`.
3. **Turn on sign-in**: *Build → Authentication → Get started → Sign-in method*: enable **Email/Password** and **Google**. Then *Settings → Authorized domains* → add `yourname.github.io` (and any custom domain).
4. **Create the database**: *Build → Firestore Database → Create database* → *Production mode* → a region near you (e.g. `us-central1`, can't be changed later).
5. **Publish the rules**: *Firestore → Rules* → replace everything with `firestore.rules` → put your email in `adminEmails()` (same as step 2) → **Publish**.
6. **Push the files to GitHub** and turn on Pages (*Settings → Pages → Deploy from branch → main / root*).

> ⚠️ Never commit `minerva-data-import.json` or backup files to GitHub: they contain staff data, and GitHub Pages repositories are usually public. `.gitignore` already excludes them.

## First run

1. Open the site → *Create an account* with your admin email → open the verification email → *I've verified my email*.
2. **Bring the data over**: *Setup* (top bar) → *Import data* → choose `minerva-data-import.json` → *Import*. That loads the roster, goals, tasks, time logs, reviews, hours and board from the claude.ai version.
3. **Who can sign up**: enter your company email domain(s) so only work emails can create accounts.
4. **Link yourself**: back on the dashboard, *Link your own account* → pick your name. Your old data moves to your new account.
5. **Invite everyone**: in the roster, type each person's work email → *Invite*. Your email app opens with a message to send. When they create an account with that email, they're linked automatically the next time an admin opens the dashboard, and their old data follows.
   (Without an invite, people pick their name and you confirm them under *Needs you → Link requests*.)
6. **Check access**: create a test employee account, link it, and open `check.html` while signed in as that account. It should say *Everything is as expected ✓*.

## Day to day

- **Someone leaves**: *Setup* → their row → **Remove access**. Their account is unlinked and blocked; their data stays. To undo, *Unblock* them under *Blocked accounts*.
- **Wrong account linked**: **Unlink**. The data stays and moves to whichever account is linked to that name next.
- **More admins**: *Setup → Admins*. They get admin access the next time they sign in.
- **Photos**: each person uploads their own on *Account*; admins can upload for anyone with *Photo* in the roster.
- **Backups**: *Setup → Backup → Download backup* every week or so. Restore with *Import data*.
- **The master Sheet** (*Minerva Team – Roles, Goals & Review Tracker*): *Setup → Master Sheet*. Each button downloads a CSV in the tab's exact columns:
  - **New rows** (new time entries, new tasks, new goals): paste into the first empty row of that tab.
  - **Updates** (approval changes, task status / time spent / completed date, goal statuses): find each row by its ID and change it.
  - Then click **Mark as added**, so the next export only has what's new. The import file already records everything the Sheet held on Dec 30, 2026, so the first export starts from there.

## Email alerts (optional, needs a card on file)

Alerts go out when: someone asks to be linked (to admins), time is approved or needs changes (to the employee), a task is assigned (to the employee).

Firebase sends them through its **Trigger Email** extension, which needs the pay-as-you-go **Blaze** plan. At this team's size it should cost nothing, but Google requires a card.

1. Firebase console → *Upgrade* → Blaze (set a budget alert of $1 if you like).
2. *Build → Extensions* → install **Trigger Email from Firestore**. Collection: `mail`. SMTP: e.g. a Gmail account with an app password (`smtps://you@gmail.com:APP_PASSWORD@smtp.gmail.com:465`) or SendGrid.
3. *Setup → Email alerts* → tick *Send email alerts* → Save.

## What changed from the claude.ai version

- Sign-in, create account, email verification, password reset, Google sign-in, Sign out and Account in the top bar.
- Wording that mentioned claude.ai and sharing the page now talks about accounts.
- Linking an account moves that person's earlier data to it (needed because claude.ai accounts don't exist here).
- Shared saves (projects, roster, hub, templates, goal edits, time history) use short locks again, so two people saving at once take turns.
- Uploaded photos are shown on boards.

## Known limits

- **The Sheet sync is manual.** On claude.ai, a scheduled job copied data between the dashboard and the master Sheet (and read Google Calendar availability and HubSpot). That job still works on the claude.ai version only, and Claude's cloud workspace can't reach Firebase, so it can't simply be pointed here. Use *Setup → Master Sheet* instead (a few minutes a week). The sync status line on the Team summary shows "Not synced yet".
- Calendar availability and HubSpot notes, which the old job brought in, have no replacement yet: people enter availability on the dashboard's Calendar page.
- The *Open the Sheet* link still opens the claude.ai Sheet.
- Profile emails, invitations and alerts only work for email addresses people actually sign in with.
- Changing someone's name on the team is done in *Setup* (the name on their account is separate).
