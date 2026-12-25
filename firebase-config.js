/**
 * NearZing Firebase Web SDK Configuration
 * -------------------------------------------------------------------------
 * Replace the placeholder values below with your Firebase Web App config:
 * Firebase Console -> Project Settings -> General -> Your apps -> Web app.
 *
 * NOTE: Firebase Web API keys are public client identifiers (not secret keys).
 * Access to `/admin` and Firestore data is strictly enforced server-side by
 * Firebase Authentication + Firestore Security Rules (`admins/{uid}`).
 */
export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_API_KEY",
  authDomain: "YOUR_PROJECT_ID.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT_ID.firebasestorage.app",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId: "YOUR_FIREBASE_WEB_APP_ID"
};

/**
 * Returns true when the Firebase config still contains template placeholders.
 * Used by `/admin` to display a clear setup guide instead of crashing.
 */
export function isFirebasePlaceholderConfig(config = firebaseConfig) {
  if (!config || typeof config !== "object") return true;
  const requiredKeys = ["apiKey", "authDomain", "projectId", "appId"];
  return requiredKeys.some((key) => {
    const value = String(config[key] ?? "").trim();
    return !value || value.includes("YOUR_");
  });
}
