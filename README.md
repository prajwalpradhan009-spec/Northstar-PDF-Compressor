<h1 align="center">NORTHSTAR</h1>

<h3 align="center">
  Your files. Made simple.
</h3>

<p align="center">
  Merge PDFs, compress and resize images, and convert between popular formats.
</p>

<p align="center">
  <a href="https://northstarpdf.is-a.software/"><strong>Open the live NorthStar app</strong></a>
</p>

<hr/>

# NorthStar — PDF & Image Tools

A secure file workspace for PDF merging and image compression, resizing, and conversion.
NorthStar includes account-based processing, a personal usage dashboard, and private,
expiring image files. The live app is available at
[northstarpdf.is-a.software](https://northstarpdf.is-a.software/).

**Built with:** React 19, Vite, Node.js 22, Express, MongoDB, PDF-Lib, Sharp, and Oxipng.

```
NORTHSTAR
├── backend/      Express API, MongoDB, pdf-lib + Sharp
└── frontend/     React 19 + Vite + React Router
```

## Features

| Route               | What it does                                                                                                                  |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `/`                 | Landing page: hero, feature grid, how-it-works, FAQ                                                                           |
| `/pdf-merge` (`/pdf-merger`) | **Account required.** Reorder and merge PDFs; the file limit is configurable (20 by default, 5 in the Render Blueprint) |
| `/image-compress` (`/image-compressor`) | **Account required.** Compress and convert JPEG, PNG, WebP and AVIF; compare outputs and download files or a ZIP |
| `/image-resize` | **Account required.** Resize by pixel dimensions or target file size, with optional aspect-ratio locking |
| `/privacy`, `/terms`, `/help` | Public policy, support and file-handling information |
| `/signin`           | Email + password sign-in                                                                                                      |
| `/signup`           | Create an account (live validation, password strength meter)                                                                  |
| `/forgot-password`  | Email OTP verification and secure password reset                                                                              |
| `/dashboard`        | Protected: merge/compression counts, bytes saved, recent activity                                                             |
| `/account`          | Protected: change display name, sign out, sign out everywhere                                                                 |

### Accounts and sessions

- **File processing requires an account.** PDF merging and image upload, compression,
  conversion, and resizing are protected by the API; route guards explain the requirement
  but are not the enforcement layer.
- **Sessions end when you reload the page.** A refresh always asks you to sign in again.
  This is deliberate: `AuthProvider` never restores a session from the cookie on boot and
  clears it instead, and since a full page load is the only thing that re-mounts the
  provider, client-side navigation keeps you signed in while a refresh does not. The
  trade-off is that opening the site in a second tab signs you out of the first.

## Requirements

- Node.js 22 or newer (Render uses Node 22)
- MongoDB Atlas, or a local MongoDB server, configured through `MONGODB_URI`
- npm

## Setup

```bash
# 1. install
npm install
npm install --prefix backend
npm install --prefix frontend

# 2. configure
copy backend\.env.example backend\.env     # Windows
# cp backend/.env.example backend/.env    # macOS / Linux
# then edit backend/.env — at minimum set JWT_SECRET and MONGODB_URI
```

Generate a secret with:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Environment variables

| Variable                 | Default                                       | Notes                                  |
| ------------------------ | --------------------------------------------- | -------------------------------------- |
| `PORT`                   | `5000`                                        | API port; Render injects its own value |
| `NODE_ENV`               | `development`                                 | `production` turns on Secure cookies   |
| `MONGODB_URI`            | `mongodb://127.0.0.1:27017/northstar`         | Database connection                    |
| `JWT_SECRET`             | —                                             | **Required.** 48+ random bytes         |
| `FRONTEND_URL`           | —                                             | Public frontend origin allowed by CORS; set to `https://northstarpdf.is-a.software` in production |
| `ALLOWED_ORIGINS`        | `http://localhost:5173,http://localhost:5000` | Additional CORS origins                |
| `SESSION_MAX_AGE_DAYS`   | `7`                                           | Session lifetime                       |
| `EMAIL_PROVIDER`         | `brevo`                                       | Transactional email provider          |
| `BREVO_API_KEY`          | —                                             | Brevo API key; server-side secret      |
| `EMAIL_FROM`             | —                                             | Sender address verified with Brevo    |
| `EMAIL_FROM_NAME`        | `NorthStar`                                   | Sender display name                    |
| `OTP_EXPIRES_MINUTES`    | `10`                                          | Reset-code lifetime (maximum 60 minutes) |
| `PDF_MAX_FILES`          | `20`                                          |                                        |
| `PDF_MAX_UPLOAD_MB`      | `50`                                          | Per file                               |
| `PDF_MAX_PAGES`          | `1000`                                        | Total pages per merge                  |
| `IMAGE_MAX_FILES`        | `20`                                          |                                        |
| `IMAGE_MAX_UPLOAD_MB`    | `15`                                          | Per file                               |
| `IMAGE_MAX_DIMENSION_PX` | `8000`                                        | Longest-edge ceiling                   |

## Run

Two terminals — this keeps hot reload fast and the API logs readable.

```bash
npm run dev:backend     # http://localhost:5000
npm run dev:frontend    # http://localhost:5173
```

Then open <http://localhost:5173>. Vite proxies `/api` to the backend port in
`backend/.env` (`5000` by default), so the auth cookie stays first-party in
development exactly as it is in production.

Local development uses the MongoDB Community Server at
`mongodb://127.0.0.1:27017/northstar`; MongoDB Compass can connect to that same
URI to inspect the database. `backend/.env.local` contains the local database
override and takes precedence over `backend/.env`, so Atlas credentials there
remain untouched.

Transactional email uses the Brevo REST API over HTTPS (port 443); no SMTP
transport or mail password is required. Set `EMAIL_PROVIDER=brevo`,
`BREVO_API_KEY`, `EMAIL_FROM` (a sender address verified with Brevo),
`EMAIL_FROM_NAME`, and `FRONTEND_URL`. Reset links and codes expire after
`OTP_EXPIRES_MINUTES` (10 by default), are single-use, and are stored only as
hashes. The API applies resend cooldowns, per-account and per-IP rate limits,
and a five-attempt verification limit.

### Production

NorthStar deploys as a **single web service**: the Express API also serves the
built React frontend (`frontend/dist`) from the same origin. Build the frontend
before starting the API:

```bash
npm install --include=dev --prefix frontend   # Vite is a devDependency
npm run build --prefix frontend
npm start --prefix backend
```

`NODE_ENV=production` makes the session cookie `Secure`, so serve it over HTTPS.
Because the API and the site share an origin, no `VITE_API_URL` is needed — the
frontend calls `/api/...` relatively (see `frontend/src/lib/api.js`).

## Deploying to Render

The Blueprint defines **one** web service (`northstar`). During its build step it
installs the backend, installs the frontend **including devDependencies**, and
builds the frontend into `frontend/dist`; at start it runs the Express API,
which serves both the API and the site from the same origin.

> **Why `--include=dev`?** Render sets `NODE_ENV=production` for the whole build.
> npm skips devDependencies in that mode, and Vite lives in `devDependencies`,
> so a plain `npm install --prefix frontend` leaves `vite: not found` and no
> `frontend/dist` is produced.

Create an Atlas cluster and database user, then set the service's `MONGODB_URI`
to the SRV connection string **including the `/northstar` database name**. Keep
credentials only in the backend environment, never in frontend variables or
committed `.env` files. Atlas Network Access must allow the Render service's
outbound IPs (allow `0.0.0.0/0` for a quick start, then tighten).

Set these values in Render (Blueprint prompts for the `sync: false` ones):

| Variable               | Value                                                        |
| ---------------------- | ------------------------------------------------------------ |
| `MONGODB_URI`          | Atlas SRV connection string ending in `/northstar`           |
| `FRONTEND_URL`         | `https://northstarpdf.is-a.software` for the custom domain; otherwise Render’s `RENDER_EXTERNAL_URL` |
| `EMAIL_PROVIDER`       | `brevo`                                                       |
| `BREVO_API_KEY`        | Brevo API key (store as a Render secret)                      |
| `EMAIL_FROM`           | Sender address on a Brevo-verified domain                     |
| `EMAIL_FROM_NAME`      | `NorthStar`                                                   |
| `OTP_EXPIRES_MINUTES`  | `10` (optional; defaults to 10)                              |

`JWT_SECRET` is generated by the Blueprint. Render supplies `PORT`; the server
binds to it. `NODE_VERSION` pins Node 22. The health check is `/api/health`.

If email delivery fails, the server logs only a sanitized provider error and
never claims successful submission. Account lookup responses remain generic to
avoid account enumeration. Set email credentials only on the API service; never
prefix them with `VITE_`.

The live site uses the custom domain
[`https://northstarpdf.is-a.software`](https://northstarpdf.is-a.software/).
Attach the domain to the Render web service and set `FRONTEND_URL` to that exact
HTTPS origin so CORS and authentication email links use the public address.

The Blueprint accepts up to five images of 5 MB each and 16 megapixels per image.
The browser reads these limits from the API. Each service instance runs one image
batch at a time with up to three waiting requests. Encoding runs in an interruptible
child process. The defaults are one Sharp thread, a 12 MB Sharp cache, a 60-second
per-image deadline and a 256 MB temporary-file budget. Use `SHARP_CONCURRENCY`,
`IMAGE_TIMEOUT_SECONDS` and `IMAGE_TEMP_MAX_MB` to tune these limits. Outputs
expire after `IMAGE_TEMP_TTL_MINUTES` (60 by default). Restarts invalidate downloads.

The image engine uses Sharp's MozJPEG, WebP and AVIF codecs and the bundled
single-threaded Oxipng WASM codec. The Render build runs the codec tests on its
own host before Vite builds the UI. Target sizes use decimal units. Presets
bound the quality search, and Custom Quality keeps the selected encoder quality.
Each attempt reads the original. An eligible original that already meets a lossy
target can be returned byte-for-byte. Dimension reduction for a target requires
the explicit scaling option. PNG stays lossless. The optional SSIM estimate compares resized grayscale previews
on a white background and does not measure perceived clarity.

The health endpoint returns HTTP 503 until MongoDB is connected. Verify it at
`https://<actual-api-service>.onrender.com/api/health` after setting the real
service URL in Render.

This repository implements PDF inspection and merging, not PDF compression.
No PDF compression endpoint or UI exists in the current codebase.

## Tests

With the API running:

```bash
npm test --prefix backend
```

End-to-end checks against the live server cover signup validation, duplicate
email, the OTP reset flow (expiry, resend cooldown, attempt limits, single-use
reset token, hashed password, and session invalidation), account-only tools,
cookie flags, PDF/image processing, dashboard aggregation, and CSP headers. The
run creates a throwaway account and deletes it afterwards.

Two browser checks drive real pages in headless Chrome, with the dev server up:

```bash
npm run test:gate --prefix backend   # guest processing gate + session restoration
npm run test:faq  --prefix backend   # Home FAQ accordion opens and stays exclusive
```

The browser checks use Node's WebSocket and Chrome DevTools. The gate test checks
public preview, authenticated processing, session restoration and logout. To run
the compressor-specific tests, build the frontend and run:

```bash
npm run build
npm run test:image --prefix backend
npm run test:image:browser --prefix backend
```

The last command uses a disposable browser profile, an in-memory verified
account and a local Express server. Set `CHROME_PATH` to your Chromium or
Chrome executable when it is outside the default Windows installation path.

## API

### Auth

| Method | Path                   | Auth | Description                                  |
| ------ | ---------------------- | ---- | -------------------------------------------- |
| POST   | `/api/auth/signup`     | –    | Accept registration. New and existing emails receive the same 202 response.   |
| POST   | `/api/auth/signin`     | –    | Sets the session cookie.                     |
| POST   | `/api/auth/forgot-password` | – | Sends a short-lived OTP with a generic response. |
| POST   | `/api/auth/verify-otp`      | – | Consumes the OTP and returns a short-lived reset token. |
| POST   | `/api/auth/resend-otp`      | – | Resends an OTP subject to cooldown and rate limits. |
| POST   | `/api/auth/reset-password`  | – | Validates the reset token and sets a new password. |
| POST   | `/api/auth/logout`     | –    | Clears the cookie.                           |
| GET    | `/api/auth/me`         | ✔    | Current user.                                |
| PATCH  | `/api/auth/me`         | ✔    | Update display name; re-issues the cookie.   |
| POST   | `/api/auth/logout-all` | ✔    | Bumps `tokenVersion`, killing every session. |
| GET    | `/api/dashboard`       | ✔    | Stats + last 8 activity rows.                |

### Tools

| Method | Path                          | Auth | Description                                                              |
| ------ | ----------------------------- | ---- | ------------------------------------------------------------------------ |
| POST   | `/api/pdf/merge`              | ✔    | `files[]` + optional `order`. Returns a PDF blob with `X-Page-Count`.    |
| POST   | `/api/pdf/inspect`            | ✔    | Page counts for the upload cards.                                        |
| POST | `/api/image/upload` | ✔ | Stage validated inputs and return owner-scoped file IDs. |
| POST | `/api/image/compress` | ✔ | Submit multipart `files` or JSON `fileIds` with encoding settings. Returns measured results and protected download URLs. Legacy callers receive inline base64. Use `responseMode=download` to omit it. |
| POST | `/api/image/convert` | ✔ | Convert uploaded or staged images to a specified output format. |
| POST | `/api/image/compress/batch` | ✔ | Compress inputs to ZIP, or stream already generated files using `{outputs: [{key, name}]}`. |
| POST | `/api/image/compress-and-zip` | ✔ | Existing ZIP endpoint. |
| GET | `/api/image/download/:filename` | ✔ | Stream an owned temporary output. |
| DELETE | `/api/image/cleanup` | ✔ | Remove the caller's temporary files, optionally restricted to `keys`. |
| GET    | `/api/image/limits`           | –    | Server-side limits, so the UI cannot drift.                              |
| GET    | `/api/health`                 | –    | Config + database status.                                                |

`opt` means activity is recorded when signed in, but the request succeeds anonymously.

## Security notes

- **Passwords** are hashed with bcrypt (12 rounds) in a Mongoose pre-save hook.
  The plain value never reaches the database, and neither the hash nor the
  password is ever returned by the API.
- **Sessions** are a JWT in an `HttpOnly`, `SameSite=Lax` cookie (`Secure` in
  production). No token is ever put in `localStorage`, so XSS cannot read it.
  A `tokenVersion` field lets you revoke every issued token at once. Sessions are
  not restored on page load, so a reload ends the session on both sides.
- **The tools are account-only** and the API enforces it: `/api/pdf/merge`,
  `/api/pdf/inspect`, `/api/image/compress` and `/api/image/compress-and-zip` all
  run behind `requireAuth`, so bypassing the client route guard gains nothing.
- **Uploads** are bounded by file count and byte limits. The image service validates file signatures and dimensions before encoding. Staged files and outputs use randomly generated names in a private temporary directory.
- **Validation** is redone on the server. The client can send any value — quality,
  dimensions, reorder permutations — and it is clamped or rejected before use.
- **Headers**: `nosniff`, `X-Frame-Options: DENY`, `no-referrer`, a locked-down
  `Permissions-Policy`, and a strict CSP (API responses get `default-src 'none'`;
  the app gets `default-src 'self'` plus `blob:` images for previews).
- **Rate limits** on auth, merge and compression endpoints.
- Errors return a clean message and status; stack traces never reach the client.

### Password reset email setup

Password reset uses the Brevo Transactional Email REST API over HTTPS, which
works on Render Free where outbound SMTP ports are blocked. Configure
`EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, a Brevo-verified `EMAIL_FROM`, and the
deployed HTTPS `FRONTEND_URL`. Email includes a single-use expiring reset link
and a one-time code fallback. Codes and reset tokens are stored only as hashes;
a successful reset invalidates existing sessions. Password-reset responses do
not reveal whether an email belongs to an account.

## Accessibility

Semantic landmarks, a skip link, labelled inputs with `aria-invalid` /
`aria-describedby` wiring, `role="alert"` for errors, focus-trapped modals with
Escape-to-close and focus restore, visible focus rings, keyboard-operable
dropzones, and `prefers-reduced-motion` support. The glass surfaces keep text
contrast above 4.5:1.

## Project layout

```
backend/
  config/         env validation, Mongo connection
  controllers/    auth + dashboard handlers
  lib/            tokens, validation helpers
  middleware/     auth guard, upload handling
  models/         User, Activity
  routes/         auth, dashboard, pdf, image
  scripts/        smoke-test.js, faq-check.js
  server.js       app wiring, security headers, static hosting

frontend/
  public/         logo-128.png, favicon-64.png
  src/
    components/   Navbar, Footer, Dropzone, RequireAuth, SignInPrompt, GlassModal,
                  Loader, toasts, icons
    context/      AuthContext (session), ToastContext (notices + confirm)
    lib/          api client, formatting helpers
    pages/        Home, PdfMerger, ImageCompressor, SignIn, ForgotPassword, SignUp,
                  Dashboard, Account
    styles/       theme.css (tokens), background.css (nebula), components.css
```

The original blue-and-gold NorthStar artwork is in `frontend/image1.png`. The header and favicon use its compass emblem. The account screens and footer use the full logo.
