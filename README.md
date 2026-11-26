# AVINYA

**Assistance & Volunteer Integration Network for Your Aid**: a community-assisted emergency response MVP for India.

A bystander sends an alert (emergency type, scene photo, GPS) without logging in. Verified doctors, medical students and trained volunteers nearby are alerted in real time, can accept, and navigate to the scene while the 108 ambulance is on its way. Admins verify responders before they can receive alerts. AVINYA supports emergency services and never replaces them: **Call 108** stays one tap away throughout an emergency.

## Quick start

```bash
npm install
cp .env.example .env        # optional: add GEMINI_API_KEY for AI guidance on "Other" alerts
npm run dev                 # API on :3001, web on http://localhost:5173
```

Camera and GPS only work in a secure context (`localhost` or HTTPS). To test on a phone on the same Wi-Fi:

```bash
npm run dev:lan             # self-signed HTTPS; open https://<your-computer-ip>:5173 and accept the warning
```

Production-style run: `npm run build && npm start` (Express serves `dist/` on `PORT`).

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Backend (`node --watch`, port 3001) + Vite (5173). Vite proxies `/api` and `/socket.io` (websockets). |
| `npm run dev:lan` | Same, with Vite on your network over self-signed HTTPS. |
| `npm test` | Server integration tests (isolated temp database): matching, 30 s radius expansion, primary selection, decline, handled, cleanup, permissions, sockets, AI error mapping, schema upgrades. |
| `npm run build` / `npm start` | Build the client and serve everything from Express. |

## Configuration

See [.env.example](.env.example). All variables are optional:

| Variable | Default |
| --- | --- |
| `PORT` | `3001` |
| `DATABASE_PATH` | `./data/emergency-response.db` (SQLite, WAL) |
| `UPLOAD_DIR` | `./data/uploads` |
| `GEMINI_API_KEY` (or `API_KEY`) | unset: "Other" alerts show the general fallback steps |
| `GEMINI_MODEL` | `gemini-3.6-flash` |
| `PASSWORD_SALT` | `mvp-development-salt` (change outside development) |
| `CLIENT_ORIGIN` | `http://localhost:5173` |
| `NODE_ENV=production` | hides upstream error details in API responses |

## Demo walkthrough

1. **Responder tab → Join as a responder** → fill the form, upload a PDF/JPG/PNG (≤ 5 MB). The account starts *pending*.
2. **Admin tab** → Verify (final; confirmed in a pop-up).
3. **Responder tab** → tap **Go online**. GPS is sent now and every 15 s.
4. In another browser profile (or a phone), tap **Get help nearby** → Call 108 → type → photo → location → Send alert.
5. The responder gets a "New emergency nearby" pop-up instantly. Accept it; the bystander's live map shows the responder, route and ETA.
6. Try **Ambulance arrived** and **Situation handled** on the bystander screen; responders update live, and handled alerts leave their list after 2 minutes.

Responders on the same computer share one GPS position. To simulate distance (for the 1 km → 2 km expansion, or a faster responder replacing the primary), override location in Chrome DevTools → *More tools → Sensors*. To switch between verified responders in a demo, tap your name at the top of the Responder tab.

## How it fits together

```
server/
  app.js                 Express + Socket.IO wiring, error handling, cleanup timer
  constants.js           Product rules (radii, 30 s expansion, freshness, TTLs, statuses)
  db.js                  Schema + startup column upgrades for older databases
  services/              emergencyService (matching, expansion, primary selection, feed),
                         responderService, aiService (Gemini), cleanupService
  routes/                Thin HTTP handlers
src/
  features/emergency/    Bystander flow, live status, first-aid guidance
  features/responder/    Registration, dashboard, alert cards
  features/admin/        Verification
  components/            App shell, help panel, map, dialogs, notices
  lib/                   API client, IST time formatting, geolocation, socket, storage, first-aid content
```

Real-time updates go to Socket.IO rooms `emergency:<id>` and `responder:<id>`. The bystander screen also polls every 3 s, so it keeps working if websockets are blocked.

## Prototype limits

- No authentication: admin pages are open, and responders are identified by `localStorage`.
- ETAs are straight-line estimates (~20 km/h) with no live traffic or routing.
- AI guidance sends only the bystander's description to Gemini, never the photo, location or records.
- Unresolved alerts are deleted after 30 minutes, resolved ones 15 minutes after resolution, along with their photos.
