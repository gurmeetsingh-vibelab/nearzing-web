# NearZing Web Portal, Legal Pages & Admin Moderation Console

Standalone, zero-build-step static site for the unified **NearZing** app (Shopper Mode & Partner Mode), deployed live on Vercel at **`https://nearzingweb.vercel.app`**.

## Live Pages & Clean Routes

| Route | Live URL | File | Purpose |
|---|---|---|---|
| `/` | `https://nearzingweb.vercel.app/` | `index.html` | Publicity & launch website for the unified **NearZing** app (Shopper & Partner Modes) |
| `/privacy` | `https://nearzingweb.vercel.app/privacy` | `privacy.html` | Privacy Policy (DPDP Act 2023 + Google Play User Data Policy + Phone OTP / Play Integrity) |
| `/terms` | `https://nearzingweb.vercel.app/terms` | `terms.html` | Terms of Service (Shopper Mode + Partner Mode + Verification/Moderation rules) |
| `/delete-account` | `https://nearzingweb.vercel.app/delete-account` | `delete-account.html` | Google Play mandatory Account & Data Deletion guide + web request helper |
| `/admin` | `https://nearzingweb.vercel.app/admin` | `admin.html` + `admin.js` | Secure Shop Verification & Moderation Console (`noindex, nofollow`) |

---

## Step A — Deploy / Update `web/` on Vercel

Because `web/` is pure static HTML, CSS, and ES Module JS (no bundler or `npm install` required), pushing updates to your connected Git repository automatically updates **`https://nearzingweb.vercel.app`** in ~10 seconds.

### Option 1: Push `web/` to its Git repository (Recommended)

```bash
cd web
git add .
git commit -m "Update NearZing web portal for unified app and live Vercel URLs"
git push origin main
```

1. In [vercel.com](https://vercel.com), leave **Framework Preset** as `Other` and **Build Command** empty (Output Directory `.`).
2. `vercel.json` automatically enables clean URL rewrites (`/privacy`, `/terms`, `/delete-account`, `/admin`) and security headers.
3. Verify all 5 live URLs:
   - `https://nearzingweb.vercel.app`
   - `https://nearzingweb.vercel.app/privacy`
   - `https://nearzingweb.vercel.app/terms`
   - `https://nearzingweb.vercel.app/delete-account`
   - `https://nearzingweb.vercel.app/admin`
4. *(Optional later)* When you attach a custom domain (e.g. `nearzing.in`), add it in **Project Settings → Domains** and update `AppConfig.kt` + canonical URLs to match.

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

5. In **Firebase Console → Authentication → Settings → Authorized domains**, add **`nearzingweb.vercel.app`** (and any custom domain you attach later).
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
4. Return to `https://nearzingweb.vercel.app/admin` and click **Re-check Access** (or sign in) — your live Shop Verification Queue loads immediately!

---

## Local Preview

Run any static HTTP server inside `web/` (ES modules require HTTP, not `file://`):

```bash
cd web
npx serve .
```
