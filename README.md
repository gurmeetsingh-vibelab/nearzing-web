# NearZing Web Portal, Legal Pages & Admin Moderation Console

Standalone, zero-build-step static site for **NearZing** (`nearzing.in`), designed to deploy directly to **Vercel** in under 60 seconds.

## Pages & Clean Routes

| Route | File | Purpose |
|---|---|---|
| `/` | `index.html` | Publicity & launch website for **NearZing** & **NearZing Partner** |
| `/privacy` | `privacy.html` | Privacy Policy (India DPDP Act, 2023 + Google Play User Data Policy) |
| `/terms` | `terms.html` | Terms of Service (Customer + Business Partner + Verification/Moderation rules) |
| `/delete-account` | `delete-account.html` | Google Play mandatory Account & Data Deletion guide + web request helper |
| `/admin` | `admin.html` + `admin.js` | Secure Shop Verification & Moderation Console (`noindex, nofollow`) |

---

## Step A — Deploy `web/` to Vercel with Custom Domain `nearzing.in`

Because `web/` is pure static HTML, CSS, and ES Module JS (no bundler or `npm install` required), you can push it to its own Git repo or deploy it directly:

### Option 1: Push `web/` to its own Git repository (Recommended)

```bash
cd web
git init
git add .
git commit -m "Initial NearZing web portal, legal docs, and admin console"
git branch -M main
git remote add origin https://github.com/<your-org>/nearzing-web.git
git push -u origin main
```

1. Open [vercel.com/new](https://vercel.com/new) and import `nearzing-web`.
2. Leave **Framework Preset** as `Other` and **Build Command** empty (Output Directory `.`).
3. Click **Deploy** — Vercel automatically applies `vercel.json` clean URL rewrites (`/privacy`, `/terms`, `/delete-account`, `/admin`) and security headers.
4. Go to **Project Settings → Domains**, add `nearzing.in` and `www.nearzing.in`, and add the DNS records Vercel provides (`A` record `76.76.21.21` / `CNAME` `cname.vercel-dns.com`) at your registrar.
5. Verify all 5 live URLs:
   - `https://nearzing.in`
   - `https://nearzing.in/privacy`
   - `https://nearzing.in/terms`
   - `https://nearzing.in/delete-account`
   - `https://nearzing.in/admin`

### Option 2: Instant Deploy via Vercel CLI

```bash
cd web
npx vercel --prod
```

---

## Step B — Connect Firebase Web SDK (`web/firebase-config.js`)

To unlock the `/admin` Shop Moderation Console:

1. Open **Firebase Console** → select your NearZing project.
2. Go to **Project Settings** (gear icon) → **General** → **Your apps**.
3. Click **Add app → Web (`</>`)**, register it as `NearZing Web Admin` (no Firebase Hosting needed), and copy the `firebaseConfig` object.
4. Paste those values into `web/firebase-config.js`:

```js
export const firebaseConfig = {
  apiKey: "AIzaSy...",
  authDomain: "your-project.firebaseapp.com",
  projectId: "your-project",
  storageBucket: "your-project.firebasestorage.app",
  messagingSenderId: "1234567890",
  appId: "1:1234567890:web:abcdef123456"
};
```

5. In **Firebase Console → Authentication → Settings → Authorized domains**, add `nearzing.in` (and your Vercel preview domain if testing there).
6. Commit & push `firebase-config.js` — Vercel redeploys in ~10 seconds.

> **Security Note:** Firebase Web `apiKey` is a public project identifier, not a secret. All admin read/write permissions are strictly enforced server-side by Firebase Authentication + `firestore.rules`.

---

## Step C — Grant Yourself Admin Access in 10 Seconds

The `/admin` console checks `admins/{yourUid}` in Cloud Firestore (matching `isAdmin()` in `firestore.rules`).

1. Make sure the latest `firestore.rules` from the main repo are deployed:
   ```bash
   firebase deploy --only firestore:rules
   ```
2. In **Firebase Console → Authentication → Users**, create (or locate) your admin email/password account and copy its **User UID**.
   *(Tip: If you sign into `/admin` first, the Access Denied screen also shows your UID with a 1-click **Copy UID** button!)*
3. Open **Firebase Console → Firestore Database → Data**:
   - Click **Start collection** → Collection ID: `admins`
   - Document ID: paste your **User UID**
   - Add fields:
     - `role` (string): `"admin"`
     - `active` (boolean): `true`
   - Click **Save**.
4. Return to `https://nearzing.in/admin` and click **Re-check Access** (or sign in) — your live Shop Verification Queue loads immediately!

---

## Local Preview

Run any static HTTP server inside `web/` (ES modules require HTTP, not `file://`):

```bash
cd web
npx serve .
```
