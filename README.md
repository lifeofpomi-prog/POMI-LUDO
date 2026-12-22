# Pomi Ludo

Online multiplayer Ludo. Zero dependencies — only Node.js 20+.

    node server/server.js        # open http://localhost:5000
    npm test

## Sign-in security
Every login path uses a one-time code (6 digits, 5-minute expiry, single use, new code on every send, 5 attempts, 30 s resend cool-down, per-address hourly limit).
- Sign up: details -> code to email/mobile -> verified account.  Log in: password -> code.  Forgot password: code -> new password (all old sessions are revoked).
- Password rules (8+, letter + number), account lock after 5 wrong passwords (15 min), generic errors, rate limits per IP.
- Google sign-in (verified by Google) and optional Facebook. Link an extra email/mobile from Profile.

### Make codes really arrive (set environment variables)
| Channel | Variables |
|---|---|
| Email (free: Gmail App Password, Brevo, Zoho...) | `SMTP_HOST` `SMTP_PORT` (587 or 465) `SMTP_USER` `SMTP_PASS` `SMTP_FROM` |
| SMS | `TWILIO_SID` `TWILIO_TOKEN` `TWILIO_FROM` — or any gateway via `SMS_WEBHOOK_URL` (POST JSON `{to,text}`) |
| Google login | `GOOGLE_CLIENT_ID` (Google Cloud Console -> OAuth Web client; add your domain as an authorised origin) |

Without these the code is printed in the server console (test mode, shown in the app). SMS providers are never free at scale; email + Google login is the recommended setup.
Other: `PORT`, `MAX_ONLINE`, `DATA_DIR`, `ADMIN_KEY` (`/api/admin/stats`, includes `houseCoins`), `TRUST_PROXY=1` behind nginx. Never set `OTP_ECHO` in production.

## Gameplay
- Formats: 2, 3, 4 players and Team 2v2, with auto-match or private rooms (create / join by code, team picker, optional entry coins).
- Online matches contain real players only. Offline: choose total players, how many are human and how many are computers.
- Dice: a 6 gives another roll; all rolled dice are kept beside the player's card and can be used in any order on any token. Three 6s in a row lose the turn.
- 15 s per action: afterwards a robot plays for that player (shown only to them — opponents see nothing). Tapping the screen takes control back. If the robot is still in control when the game ends, the player's coins/XP are forfeited and go to the game owner (`houseCoins`).

## Free hosting: Render + Supabase
1. Supabase -> SQL Editor -> run `supabase.sql`.
2. Supabase -> Authentication -> Providers: enable Email and Google (Google needs a free OAuth client from Google Cloud Console; paste its ID/secret in Supabase; add the Supabase callback URL shown there).
3. Supabase -> Authentication -> Email Templates -> "Magic Link": include `{{ .Token }}` so the email shows the 6-digit code. Authentication -> URL Configuration: Site URL = your Render URL.
4. Supabase -> Authentication -> SMTP: add Gmail App Password (the built-in sender allows only a few emails per hour).
5. Render -> New Web Service from this folder: Build `echo ok`, Start `node server/server.js`. Environment: `SUPABASE_SERVICE_KEY` (Supabase -> Settings -> API -> service_role, keep secret) and `TRUST_PROXY=1`.
`SUPABASE_URL` / `SUPABASE_ANON_KEY` default to your project; override via env if needed.

## Friends, ads, levels, VIP, skins
- Friends panel (Home -> Friends): Search / Requests / Friends + Recent players.
- Rewarded ads: 100 coins per ad, 10 per day (`server/skins.js` -> `ADS`). The ad is shown through a bridge: set `window.PomiRewardedAd = { show(adUnitId) -> Promise<boolean> }` from your ad SDK. Put your real AdMob unit in the `ADMOB_REWARDED_UNIT_ID` env var (a Google TEST unit is the default). A 5 s sample ad is shown until a bridge exists. Note: AdMob itself only runs inside a native Android app, not in a plain web page.
- Levels 1-100 saved with the account; win = 100 XP, loss = 30 XP. VIP unlocks at level 5 (daily bonus x2, VIP frame, chat badge). Skins unlock by level (catalogue in `server/skins.js`, looks in `public/css/app.css`).
