# BitBot Local Setup Guide

How to run BitBot on your own machine with a test Discord server, a local database, and Google Calendar sync.

> Use your **own** test bot and test server. Never use the production bot token for development.

## Prerequisites

- Node.js 18 or newer (`node -v` to check)
- Git
- A Discord account
- A Google account
- One of: Docker Desktop, or a free MongoDB Atlas account

## 1. Clone and install

```bash
git clone https://github.com/utdesign-makerspace/BitBot.git
cd BitBot
npm install
```

`npm install` will print a vulnerability warning. That's expected for older dependencies, so don't run `npm audit fix --force`.

## 2. Create your `.env`

```bash
cp .env.example .env
```

Format rules: one `KEY=value` per line, no quotes, no spaces around `=`. Make sure the file is named `.env` and not `.env.txt` (Windows Notepad can do this).

The variables you need for the bot and the calendar are:

| Variable | Where it comes from |
|---|---|
| `DISCORD_TOKEN` | Step 3 |
| `CLIENT_ID` | Step 3 |
| `GUILD_ID` | Step 3 |
| `MONGODB_SRV` | Step 4 |
| `CALENDAR_ID` | Step 5 |

The other variables (LDAP, MQTT, printer API keys, Moodle, Sentry) belong to other features. LDAP sync is skipped when not running in production. If a feature you aren't working on blocks startup, check the error and set or disable it on your own branch without committing that change.

## 3. Discord test bot

1. Go to https://discord.com/developers/applications and click **New Application**.
2. **Bot** tab: click **Reset Token** and copy it into `DISCORD_TOKEN`.
3. **General Information** tab: copy the **Application ID** into `CLIENT_ID`.
4. In Discord, enable Developer Mode (Settings → Advanced).
5. Create a private test server. Right-click its icon, choose **Copy Server ID**, and put it in `GUILD_ID`.
6. Invite the bot: **OAuth2 → URL Generator**.
   - Scopes: `bot`, `applications.commands`
   - Permissions: **Manage Events**, **Send Messages**
   - Open the generated URL and add the bot to your test server.
7. If login fails with "Used disallowed intents", enable the needed intents on the **Bot** tab.

## 4. MongoDB

Pick one.

**Option A: Docker (local)**

Start Docker Desktop and wait until the engine is running, then:

```bash
docker run -d -p 27017:27017 --name bitbot-mongo mongo
```

In `.env`:

```
MONGODB_SRV=mongodb://127.0.0.1:27017/bitbot
```

On later days, restart it with `docker start bitbot-mongo`.

**Option B: MongoDB Atlas (hosted, free)**

1. Create a free **M0** cluster at https://www.mongodb.com/atlas.
2. Create a database user and save the password.
3. Under **Network Access**, add your IP address.
4. **Connect → Drivers**, copy the `mongodb+srv://...` string, replace `<password>`, and put it in `MONGODB_SRV`. URL-encode special characters in the password (`@` becomes `%40`).

## 5. Google Calendar

The bot reads upcoming events (next 2 weeks) from a Google Calendar and mirrors them as Discord Scheduled Events. The sync is one-way (Google → Discord) and runs on startup and then hourly.

It authenticates with a **service account**, which is a robot Google account with its own key file.

### 5a. Enable the API

1. Go to https://console.cloud.google.com and create a project.
2. **APIs & Services → Library**, search **Google Calendar API**, click **Enable**.

### 5b. Create the service account and key

1. **IAM & Admin → Service Accounts → Create service account**. Any name works, and you can skip the optional role steps.
2. Open the new account, go to the **Keys** tab, then **Add key → Create new key → JSON**.
3. Rename the downloaded file to `google-credentials.json` and place it in the **repository root**, next to `package.json`.

The path is relative to where you launch the bot, so always run `npm start` from the repo root.

> **Never commit this file.** Confirm it's ignored:
>
> ```bash
> git check-ignore google-credentials.json
> ```
>
> If that prints nothing, add `google-credentials.json` to `.gitignore` first.

Some organization-managed Google accounts block service account key creation. If so, use a personal Google account for your test project.

### 5c. Share a calendar with the service account

1. Open `google-credentials.json` and copy the `client_email` value (it ends in `iam.gserviceaccount.com`).
2. In Google Calendar, create a test calendar.
3. Open its **Settings and sharing → Share with specific people → Add people**, paste the service account email, and give it **See all event details**.
4. On the same page, under **Integrate calendar**, copy the **Calendar ID** into `CALENDAR_ID` in `.env`.
5. Add a few events that start within the next 2 weeks. Events outside that window are ignored.

## 6. Run it

```bash
npm start
```

A healthy startup looks like this:

```
⚠️ You are not running in production! LDAP sync will not run.
🟢 Connected to the database.
🟢 Reloaded slash commands.
🟢 Connected to Discord.
- Updating calendar for <your server>... -
📆 <event name> event at <time> created on Discord
```

Check the **Events** tab of your test server. Restarting the bot should not create duplicates.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Expected token to be set for this request` or `TokenInvalid` | `DISCORD_TOKEN` is blank | Set it in `.env` (step 3) |
| `MongoParseError: Invalid scheme` | `MONGODB_SRV` is blank | Step 4 |
| `docker: error during connect ... dockerDesktopLinuxEngine` | Docker Desktop isn't running | Start Docker Desktop and wait for the engine |
| `ENOENT ... google-credentials.json` | Key file missing, or you ran from the wrong folder | Step 5b, and run from the repo root |
| `Missing required parameters: calendarId` | `CALENDAR_ID` is blank or `.env` isn't loading | Step 5c |
| Google 404 `notFound` | Wrong calendar ID, or calendar not shared with the service account | Step 5c |
| Google 403 `accessNotConfigured` | Calendar API not enabled in that Cloud project | Step 5a |
| `invalid_grant` or Invalid JWT | Bad or deleted key, or system clock is off | Create a new key; check your clock |
| Discord "Missing Permissions" (50013) when creating events | Bot lacks **Manage Events** | Re-invite or adjust role permissions |
| Events appear at the wrong time | Calendar or machine timezone mismatch | Check the calendar's timezone setting |
| No events created, no errors | No events in the next 2 weeks, or they're already in the past | Add upcoming events |

If the calendar sync fails, the error is logged as `Calendar sync failed:` and the bot stays online. The sync retries at the top of the next hour.

## Security checklist before committing

- [ ] `git status` shows neither `.env` nor `google-credentials.json`
- [ ] No tokens, keys, or personal IDs in your diff
- [ ] You didn't commit local-only workarounds (for example, commented-out LDAP or MQTT code)