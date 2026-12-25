import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  updateDoc
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

import { firebaseConfig, isFirebasePlaceholderConfig } from "./firebase-config.js";

/* ==========================================================================
   Constants & State
   ========================================================================== */

const REJECT_CHIPS = [
  "Blurry/missing storefront photo",
  "Incorrect map location pin",
  "Incomplete shop details",
  "Unverifiable phone number",
  "Missing or invalid opening hours",
  "Duplicate or ineligible listing"
];

const SUSPEND_CHIPS = [
  "Misleading offers or bait-and-switch pricing",
  "Repeated shopper complaints",
  "Prohibited or restricted goods",
  "Unreachable or permanently closed storefront",
  "Terms of Service violation"
];

const SHOP_TYPE_LABELS = {
  STORE: "Local Store",
  MALL: "Mall / Plaza",
  RESTAURANT: "Restaurant / Cafe",
  SERVICE: "Service Provider",
  SUPERMARKET: "Supermarket"
};

const ORDERED_DAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday"
];

const state = {
  user: null,
  isAdmin: false,
  shops: [],
  activeFilter: "PENDING",
  searchQuery: "",
  inspectedShopId: null,
  reasonAction: null, // { shopId, shopName, targetStatus: "REJECTED" | "SUSPENDED" }
  busyShopIds: new Set()
};

let auth = null;
let db = null;

/* ==========================================================================
   DOM References
   ========================================================================== */

const dom = {
  configWarningBanner: document.getElementById("configWarningBanner"),
  loadingView: document.getElementById("loadingView"),
  loginView: document.getElementById("loginView"),
  deniedView: document.getElementById("deniedView"),
  dashboardView: document.getElementById("dashboardView"),

  adminUserChip: document.getElementById("adminUserChip"),
  signOutBtn: document.getElementById("signOutBtn"),
  themeToggle: document.getElementById("themeToggle"),

  loginForm: document.getElementById("loginForm"),
  loginEmail: document.getElementById("loginEmail"),
  loginPassword: document.getElementById("loginPassword"),
  loginError: document.getElementById("loginError"),
  loginSubmitBtn: document.getElementById("loginSubmitBtn"),

  deniedEmail: document.getElementById("deniedEmail"),
  deniedUid: document.getElementById("deniedUid"),
  copyUidBtn: document.getElementById("copyUidBtn"),
  retryAdminBtn: document.getElementById("retryAdminBtn"),
  deniedSignOutBtn: document.getElementById("deniedSignOutBtn"),

  lastSyncedLabel: document.getElementById("lastSyncedLabel"),
  refreshBtn: document.getElementById("refreshBtn"),
  kpiGrid: document.getElementById("kpiGrid"),
  kpiTotal: document.getElementById("kpiTotal"),
  kpiPending: document.getElementById("kpiPending"),
  kpiRequested: document.getElementById("kpiRequested"),
  kpiVerified: document.getElementById("kpiVerified"),
  kpiRejected: document.getElementById("kpiRejected"),
  kpiSuspended: document.getElementById("kpiSuspended"),

  filterTabs: document.getElementById("filterTabs"),
  tabCountPending: document.getElementById("tabCountPending"),
  tabCountRequested: document.getElementById("tabCountRequested"),
  tabCountVerified: document.getElementById("tabCountVerified"),
  tabCountRejected: document.getElementById("tabCountRejected"),
  tabCountSuspended: document.getElementById("tabCountSuspended"),
  tabCountAll: document.getElementById("tabCountAll"),

  searchInput: document.getElementById("searchInput"),
  shopsLoading: document.getElementById("shopsLoading"),
  shopsError: document.getElementById("shopsError"),
  shopGrid: document.getElementById("shopGrid"),
  shopsEmpty: document.getElementById("shopsEmpty"),

  inspectDrawerBackdrop: document.getElementById("inspectDrawerBackdrop"),
  drawerShopTitle: document.getElementById("drawerShopTitle"),
  drawerShopMeta: document.getElementById("drawerShopMeta"),
  drawerBody: document.getElementById("drawerBody"),
  drawerFooter: document.getElementById("drawerFooter"),
  closeDrawerBtn: document.getElementById("closeDrawerBtn"),

  reasonModalBackdrop: document.getElementById("reasonModalBackdrop"),
  reasonModalTitle: document.getElementById("reasonModalTitle"),
  reasonModalSubtitle: document.getElementById("reasonModalSubtitle"),
  reasonChips: document.getElementById("reasonChips"),
  reasonTextarea: document.getElementById("reasonTextarea"),
  reasonError: document.getElementById("reasonError"),
  closeReasonModalBtn: document.getElementById("closeReasonModalBtn"),
  cancelReasonBtn: document.getElementById("cancelReasonBtn"),
  confirmReasonBtn: document.getElementById("confirmReasonBtn"),

  toastContainer: document.getElementById("toastContainer")
};

/* ==========================================================================
   Safe Formatting & Utility Helpers
   ========================================================================== */

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeHttpUrl(url) {
  if (!url || typeof url !== "string") return "";
  const trimmed = url.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

function sanitizePhoneHref(phone) {
  const cleaned = String(phone ?? "").replace(/[^\d+]/g, "");
  return cleaned.length >= 7 ? `tel:${cleaned}` : "";
}

function sanitizeWhatsAppHref(whatsapp) {
  const digits = String(whatsapp ?? "").replace(/\D/g, "");
  if (digits.length < 7) return "";
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}`;
}

function hasValidCoordinates(address) {
  if (!address || typeof address !== "object") return false;
  const lat = Number(address.latitude);
  const lng = Number(address.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

function buildGoogleMapsUrl(address) {
  if (!hasValidCoordinates(address)) return "";
  const lat = Number(address.latitude).toFixed(6);
  const lng = Number(address.longitude).toFixed(6);
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${lat},${lng}`)}`;
}

function normalizeStatus(rawStatus) {
  const upper = String(rawStatus ?? "PENDING").trim().toUpperCase();
  if (["PENDING", "VERIFIED", "REJECTED", "SUSPENDED"].includes(upper)) {
    return upper;
  }
  return "PENDING";
}

function extractCategory(shop) {
  if (shop.category && typeof shop.category === "object") {
    return {
      id: String(shop.category.id ?? "").trim(),
      name: String(shop.category.name ?? "").trim()
    };
  }
  if (typeof shop.category === "string") {
    return { id: shop.category.trim(), name: shop.category.trim() };
  }
  return { id: "", name: "" };
}

function computeReadinessChecklist(shop) {
  const name = String(shop.name ?? "").trim();
  const category = extractCategory(shop);
  const bannerUrl = String(shop.bannerUrl ?? "").trim();
  const phone = String(shop.contactInfo?.phone ?? "").trim();
  const hoursCount =
    shop.businessHours && typeof shop.businessHours === "object"
      ? Object.keys(shop.businessHours).length
      : 0;

  return [
    {
      label: "Shop name & category",
      isComplete: name.length >= 2 && category.id.length > 0
    },
    {
      label: "Storefront banner photo",
      isComplete: bannerUrl.length > 0
    },
    {
      label: "Exact map location pin",
      isComplete: hasValidCoordinates(shop.address)
    },
    {
      label: "Contact phone number",
      isComplete: phone.length >= 7
    },
    {
      label: "Business opening hours",
      isComplete: hoursCount > 0
    }
  ];
}

function formatAddress(address) {
  if (!address || typeof address !== "object") return "Address not provided";
  if (address.formattedAddress && String(address.formattedAddress).trim()) {
    return String(address.formattedAddress).trim();
  }
  const parts = [address.street, address.city, address.state, address.zipCode]
    .map((p) => String(p ?? "").trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : "Address not provided";
}

function formatTimestamp(ms) {
  const num = Number(ms);
  if (!Number.isFinite(num) || num <= 0) return "—";
  try {
    return new Date(num).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  } catch {
    return "—";
  }
}

function statusBadgeHtml(status) {
  switch (status) {
    case "VERIFIED":
      return '<span class="badge badge-success">Verified</span>';
    case "REJECTED":
      return '<span class="badge badge-danger">Rejected</span>';
    case "SUSPENDED":
      return '<span class="badge badge-neutral">Suspended</span>';
    case "PENDING":
    default:
      return '<span class="badge badge-warning">Pending</span>';
  }
}

function showToast(message, type = "info") {
  const toast = document.createElement("div");
  toast.className = `toast ${type}`;
  toast.textContent = message;
  dom.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.remove();
  }, 4200);
}

function showView(viewName) {
  dom.loadingView.style.display = viewName === "loading" ? "block" : "none";
  dom.loginView.style.display = viewName === "login" ? "block" : "none";
  dom.deniedView.style.display = viewName === "denied" ? "block" : "none";
  dom.dashboardView.style.display = viewName === "dashboard" ? "block" : "none";
}

function friendlyFirebaseError(err) {
  const code = err?.code || "";
  if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
    return "Invalid email or password. Please verify your admin credentials.";
  }
  if (code === "auth/invalid-email") {
    return "Please enter a valid email address.";
  }
  if (code === "auth/too-many-requests") {
    return "Too many failed attempts. Please wait a moment and try again.";
  }
  if (code === "permission-denied") {
    return "Permission denied by Firestore Security Rules. Ensure your admins/{uid} doc exists and latest firestore.rules are deployed.";
  }
  if (code === "auth/network-request-failed" || code === "unavailable") {
    return "Network error communicating with Firebase. Check your connection and try again.";
  }
  return err?.message || "An unexpected error occurred.";
}

/* ==========================================================================
   Admin Authorization Check
   ========================================================================== */

async function checkIsAdmin(user) {
  if (!user || !db) return false;
  try {
    const tokenResult = await user.getIdTokenResult();
    if (tokenResult?.claims?.admin === true) {
      return true;
    }
  } catch {
    // Fall through to Firestore admins/{uid} check
  }

  try {
    const adminRef = doc(db, "admins", user.uid);
    const snap = await getDoc(adminRef);
    return snap.exists();
  } catch (err) {
    console.warn("Admin verification check failed:", err);
    return false;
  }
}

/* ==========================================================================
   Firestore Data Loading & Moderation Mutations
   ========================================================================== */

async function loadShops() {
  if (!db || !state.isAdmin) return;
  dom.shopsError.style.display = "none";
  dom.shopsLoading.style.display = "block";
  dom.shopGrid.innerHTML = "";
  dom.shopsEmpty.style.display = "none";
  dom.refreshBtn.disabled = true;

  try {
    const snap = await getDocs(collection(db, "shops"));
    const items = [];
    snap.forEach((docSnap) => {
      const data = docSnap.data() || {};
      items.push({
        ...data,
        id: docSnap.id,
        verificationStatus: normalizeStatus(data.verificationStatus),
        verificationSubmittedAt: Number(data.verificationSubmittedAt) || 0,
        verificationNote: String(data.verificationNote ?? ""),
        updatedAt: Number(data.updatedAt) || Number(data.createdAt) || 0,
        createdAt: Number(data.createdAt) || 0,
        active: data.active !== false
      });
    });

    // Prioritize verification-requested shops first, then most recently updated
    items.sort((a, b) => {
      const aReq = a.verificationStatus === "PENDING" && a.verificationSubmittedAt > 0 ? 1 : 0;
      const bReq = b.verificationStatus === "PENDING" && b.verificationSubmittedAt > 0 ? 1 : 0;
      if (aReq !== bReq) return bReq - aReq;
      return (b.verificationSubmittedAt || b.updatedAt) - (a.verificationSubmittedAt || a.updatedAt);
    });

    state.shops = items;
    dom.lastSyncedLabel.textContent = `Synced ${new Date().toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    })}`;
    renderDashboard();
  } catch (err) {
    dom.shopsError.textContent = friendlyFirebaseError(err);
    dom.shopsError.style.display = "block";
    showToast(friendlyFirebaseError(err), "error");
  } finally {
    dom.shopsLoading.style.display = "none";
    dom.refreshBtn.disabled = false;
  }
}

async function moderateShop(shopId, targetStatus, note = "") {
  if (!db || !state.isAdmin || state.busyShopIds.has(shopId)) return;
  const shop = state.shops.find((s) => s.id === shopId);
  if (!shop) return;

  state.busyShopIds.add(shopId);
  renderDashboard();
  if (state.inspectedShopId === shopId) {
    renderInspectDrawer(shop);
  }

  const now = Date.now();
  const payload = {
    verificationStatus: targetStatus,
    verificationNote: targetStatus === "VERIFIED" ? "" : String(note || "").trim(),
    updatedAt: now
  };

  try {
    await updateDoc(doc(db, "shops", shopId), payload);
    shop.verificationStatus = payload.verificationStatus;
    shop.verificationNote = payload.verificationNote;
    shop.updatedAt = payload.updatedAt;

    const actionLabels = {
      VERIFIED: `Approved & verified "${shop.name || shop.id}"`,
      REJECTED: `Rejected "${shop.name || shop.id}"`,
      SUSPENDED: `Suspended "${shop.name || shop.id}"`
    };
    showToast(actionLabels[targetStatus] || "Shop updated.", targetStatus === "VERIFIED" ? "success" : "warning");
  } catch (err) {
    showToast(`Failed to update shop: ${friendlyFirebaseError(err)}`, "error");
  } finally {
    state.busyShopIds.delete(shopId);
    renderDashboard();
    if (state.inspectedShopId === shopId) {
      renderInspectDrawer(shop);
    }
  }
}

/* ==========================================================================
   Filtering & Rendering
   ========================================================================== */

function getCounts() {
  const counts = {
    ALL: state.shops.length,
    PENDING: 0,
    REQUESTED: 0,
    VERIFIED: 0,
    REJECTED: 0,
    SUSPENDED: 0
  };
  for (const shop of state.shops) {
    const st = shop.verificationStatus;
    if (st === "PENDING") counts.PENDING += 1;
    else if (st === "VERIFIED") counts.VERIFIED += 1;
    else if (st === "REJECTED") counts.REJECTED += 1;
    else if (st === "SUSPENDED") counts.SUSPENDED += 1;

    if (shop.verificationSubmittedAt > 0 && st !== "VERIFIED") {
      counts.REQUESTED += 1;
    }
  }
  return counts;
}

function getFilteredShops() {
  const q = state.searchQuery.trim().toLowerCase();
  return state.shops.filter((shop) => {
    if (state.activeFilter === "REQUESTED") {
      if (!(shop.verificationSubmittedAt > 0 && shop.verificationStatus !== "VERIFIED")) {
        return false;
      }
    } else if (state.activeFilter !== "ALL") {
      if (shop.verificationStatus !== state.activeFilter) {
        return false;
      }
    }

    if (!q) return true;
    const category = extractCategory(shop);
    const haystack = [
      shop.name,
      shop.id,
      shop.address?.city,
      shop.address?.street,
      shop.address?.formattedAddress,
      shop.contactInfo?.phone,
      shop.whatsappNumber,
      shop.businessRegistrationNumber,
      category.name,
      shop.mallName
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return haystack.includes(q);
  });
}

function renderDashboard() {
  const counts = getCounts();

  dom.kpiTotal.textContent = counts.ALL;
  dom.kpiPending.textContent = counts.PENDING;
  dom.kpiRequested.textContent = counts.REQUESTED;
  dom.kpiVerified.textContent = counts.VERIFIED;
  dom.kpiRejected.textContent = counts.REJECTED;
  dom.kpiSuspended.textContent = counts.SUSPENDED;

  dom.tabCountPending.textContent = counts.PENDING;
  dom.tabCountRequested.textContent = counts.REQUESTED;
  dom.tabCountVerified.textContent = counts.VERIFIED;
  dom.tabCountRejected.textContent = counts.REJECTED;
  dom.tabCountSuspended.textContent = counts.SUSPENDED;
  dom.tabCountAll.textContent = counts.ALL;

  dom.filterTabs.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.filter === state.activeFilter);
  });
  dom.kpiGrid.querySelectorAll(".kpi-card").forEach((card) => {
    card.classList.toggle("active", card.dataset.filter === state.activeFilter);
  });

  const filtered = getFilteredShops();
  if (filtered.length === 0) {
    dom.shopGrid.innerHTML = "";
    dom.shopsEmpty.style.display = "block";
    return;
  }

  dom.shopsEmpty.style.display = "none";
  dom.shopGrid.innerHTML = filtered.map(renderShopCardHtml).join("");
}

function renderShopCardHtml(shop) {
  const banner = safeHttpUrl(shop.bannerUrl);
  const logo = safeHttpUrl(shop.logoUrl);
  const category = extractCategory(shop);
  const shopTypeLabel = SHOP_TYPE_LABELS[String(shop.shopType || "STORE").toUpperCase()] || "Local Store";
  const checklist = computeReadinessChecklist(shop);
  const completed = checklist.filter((c) => c.isComplete).length;
  const initials = (String(shop.name || "NZ").trim().slice(0, 2) || "NZ").toUpperCase();
  const isBusy = state.busyShopIds.has(shop.id);
  const requestedPill =
    shop.verificationSubmittedAt > 0 && shop.verificationStatus !== "VERIFIED"
      ? '<span class="badge badge-brand">Requested</span>'
      : "";
  const inactivePill = !shop.active ? '<span class="badge badge-neutral">Inactive</span>' : "";
  const regId = String(shop.businessRegistrationNumber || "").trim();

  const dotsHtml = checklist
    .map((item) => `<span class="readiness-dot ${item.isComplete ? "ok" : ""}" title="${escapeHtml(item.label)}"></span>`)
    .join("");

  const actionButtons = buildCardActionButtons(shop, isBusy);

  return `
    <article class="shop-card" data-shop-id="${escapeHtml(shop.id)}">
      <div class="shop-banner">
        ${
          banner
            ? `<img src="${escapeHtml(banner)}" alt="${escapeHtml(shop.name || "Shop")} banner" loading="lazy" />`
            : `<span>No storefront banner uploaded</span>`
        }
        <div class="shop-banner-badges">
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${statusBadgeHtml(shop.verificationStatus)}
            ${requestedPill}
            ${inactivePill}
          </div>
        </div>
      </div>

      <div class="shop-card-body">
        <div class="shop-card-top">
          <div class="shop-logo-avatar">
            ${
              logo
                ? `<img src="${escapeHtml(logo)}" alt="" style="width:100%;height:100%;object-fit:cover;" loading="lazy" />`
                : escapeHtml(initials)
            }
          </div>
          <div style="min-width:0;">
            <h3 class="shop-title" title="${escapeHtml(shop.name || "Unnamed Shop")}">${escapeHtml(shop.name || "Unnamed Shop")}</h3>
            <div class="shop-subtitle">${escapeHtml(category.name || "Uncategorized")} &middot; ${escapeHtml(shopTypeLabel)}</div>
          </div>
        </div>

        <div class="shop-meta-list">
          <div class="shop-meta-row" title="${escapeHtml(formatAddress(shop.address))}">
            <span><strong>Address:</strong> ${escapeHtml(formatAddress(shop.address))}</span>
          </div>
          <div class="shop-meta-row">
            <span><strong>Phone:</strong> ${escapeHtml(shop.contactInfo?.phone || "Not listed")}</span>
          </div>
          ${
            regId
              ? `<div class="shop-meta-row"><span><strong>GSTIN / Reg ID:</strong> <code>${escapeHtml(regId)}</code></span></div>`
              : ""
          }
          ${
            shop.verificationSubmittedAt > 0
              ? `<div class="shop-meta-row"><span><strong>Submitted:</strong> ${escapeHtml(formatTimestamp(shop.verificationSubmittedAt))}</span></div>`
              : ""
          }
        </div>

        <div class="readiness-bar">
          <span><strong>${completed}/5</strong> Readiness Checks</span>
          <div class="readiness-dots">${dotsHtml}</div>
        </div>

        ${
          shop.verificationNote
            ? `<div class="shop-note-box"><strong>Note:</strong> ${escapeHtml(shop.verificationNote)}</div>`
            : ""
        }
      </div>

      <div class="shop-card-actions">
        <button type="button" class="btn btn-secondary btn-sm" data-action="inspect" data-shop-id="${escapeHtml(shop.id)}">
          Inspect
        </button>
        ${actionButtons}
      </div>
    </article>
  `;
}

function buildCardActionButtons(shop, isBusy) {
  const disabledAttr = isBusy ? "disabled" : "";
  const idAttr = `data-shop-id="${escapeHtml(shop.id)}"`;
  const parts = [];

  if (shop.verificationStatus !== "VERIFIED") {
    parts.push(
      `<button type="button" class="btn btn-success btn-sm" data-action="approve" ${idAttr} ${disabledAttr}>${
        shop.verificationStatus === "SUSPENDED" ? "Restore &amp; Verify" : "Approve"
      }</button>`
    );
  }

  if (shop.verificationStatus === "PENDING" || shop.verificationStatus === "VERIFIED") {
    if (shop.verificationStatus === "PENDING") {
      parts.push(
        `<button type="button" class="btn btn-danger-soft btn-sm" data-action="reject" ${idAttr} ${disabledAttr}>Reject</button>`
      );
    } else {
      parts.push(
        `<button type="button" class="btn btn-warning-soft btn-sm" data-action="suspend" ${idAttr} ${disabledAttr}>Suspend</button>`
      );
    }
  } else if (shop.verificationStatus === "REJECTED") {
    parts.push(
      `<button type="button" class="btn btn-warning-soft btn-sm" data-action="suspend" ${idAttr} ${disabledAttr}>Suspend</button>`
    );
  }

  return parts.join("");
}

/* ==========================================================================
   Inspect Drawer
   ========================================================================== */

function openInspectDrawer(shopId) {
  const shop = state.shops.find((s) => s.id === shopId);
  if (!shop) return;
  state.inspectedShopId = shopId;
  renderInspectDrawer(shop);
  dom.inspectDrawerBackdrop.classList.add("open");
}

function closeInspectDrawer() {
  state.inspectedShopId = null;
  dom.inspectDrawerBackdrop.classList.remove("open");
}

function renderInspectDrawer(shop) {
  const banner = safeHttpUrl(shop.bannerUrl);
  const logo = safeHttpUrl(shop.logoUrl);
  const website = safeHttpUrl(shop.contactInfo?.website);
  const mapsUrl = buildGoogleMapsUrl(shop.address);
  const phoneHref = sanitizePhoneHref(shop.contactInfo?.phone);
  const whatsappHref = sanitizeWhatsAppHref(shop.whatsappNumber);
  const category = extractCategory(shop);
  const shopTypeLabel = SHOP_TYPE_LABELS[String(shop.shopType || "STORE").toUpperCase()] || "Local Store";
  const checklist = computeReadinessChecklist(shop);
  const completed = checklist.filter((c) => c.isComplete).length;
  const isBusy = state.busyShopIds.has(shop.id);

  dom.drawerShopTitle.textContent = shop.name || "Unnamed Shop";
  dom.drawerShopMeta.innerHTML = `${statusBadgeHtml(shop.verificationStatus)} &middot; ID: <code>${escapeHtml(shop.id)}</code>`;

  const hoursRows = ORDERED_DAYS.map((day) => {
    const entry = findDayHours(shop.businessHours, day);
    let text = "Not set";
    if (entry) {
      text = entry.closed ? "Closed" : `${entry.opensAt || "09:00"} – ${entry.closesAt || "21:00"}`;
    }
    return `<dt>${day}</dt><dd>${escapeHtml(text)}</dd>`;
  }).join("");

  const checklistHtml = checklist
    .map(
      (item) => `
      <li>
        <span>${escapeHtml(item.label)}</span>
        <span class="badge ${item.isComplete ? "badge-success" : "badge-danger"}">
          ${item.isComplete ? "Complete" : "Missing"}
        </span>
      </li>`
    )
    .join("");

  dom.drawerBody.innerHTML = `
    <div class="detail-section">
      <div style="border-radius: var(--radius-md); overflow: hidden; border: 1px solid var(--border); margin-bottom: 12px; height: 170px; background: var(--surface-elevated); display:flex; align-items:center; justify-content:center; color: var(--text-muted);">
        ${
          banner
            ? `<img src="${escapeHtml(banner)}" alt="Storefront banner" style="width:100%;height:100%;object-fit:cover;" />`
            : `<span>No storefront banner photo</span>`
        }
      </div>
      <div style="display:flex; align-items:center; gap: 12px;">
        <div class="shop-logo-avatar" style="width:52px;height:52px;">
          ${
            logo
              ? `<img src="${escapeHtml(logo)}" alt="Shop logo" style="width:100%;height:100%;object-fit:cover;" />`
              : escapeHtml((shop.name || "NZ").slice(0, 2).toUpperCase())
          }
        </div>
        <div>
          <div style="font-weight:700; font-size:16px;">${escapeHtml(shop.name || "Unnamed Shop")}</div>
          <div style="font-size:13px; color: var(--text-secondary);">
            ${escapeHtml(category.name || "Uncategorized")}${shop.subcategory ? ` / ${escapeHtml(shop.subcategory)}` : ""} &middot; ${escapeHtml(shopTypeLabel)}
          </div>
        </div>
      </div>
      ${
        shop.description
          ? `<p style="margin: 12px 0 0; font-size: 13.5px; color: var(--text-secondary);">${escapeHtml(shop.description)}</p>`
          : ""
      }
    </div>

    ${
      shop.verificationNote
        ? `<div class="detail-section"><div class="callout callout-warning" style="margin:0;"><strong>Current Moderation Note:</strong> ${escapeHtml(shop.verificationNote)}</div></div>`
        : ""
    }

    <div class="detail-section">
      <h3>5-Point Readiness Checklist (${completed}/5)</h3>
      <ul class="checklist">${checklistHtml}</ul>
    </div>

    <div class="detail-section">
      <h3>Location &amp; Venue</h3>
      <dl class="detail-kv">
        <dt>Full Address</dt>
        <dd>${escapeHtml(formatAddress(shop.address))}</dd>
        ${shop.mallName ? `<dt>Mall / Plaza</dt><dd>${escapeHtml(shop.mallName)}</dd>` : ""}
        ${shop.floorOrUnit ? `<dt>Floor / Unit</dt><dd>${escapeHtml(shop.floorOrUnit)}</dd>` : ""}
        <dt>GPS Coordinates</dt>
        <dd>${
          hasValidCoordinates(shop.address)
            ? `<code>${Number(shop.address.latitude).toFixed(6)}, ${Number(shop.address.longitude).toFixed(6)}</code>`
            : '<span style="color:var(--danger);">Missing or invalid (0, 0)</span>'
        }</dd>
      </dl>
      ${
        mapsUrl
          ? `<div style="margin-top: 12px;">
              <a href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">
                Open in Google Maps &nearr;
              </a>
            </div>`
          : ""
      }
    </div>

    <div class="detail-section">
      <h3>Contact &amp; Business Registration</h3>
      <dl class="detail-kv">
        <dt>Phone</dt>
        <dd>${
          phoneHref
            ? `<a href="${escapeHtml(phoneHref)}">${escapeHtml(shop.contactInfo.phone)}</a>`
            : escapeHtml(shop.contactInfo?.phone || "Not listed")
        }</dd>
        <dt>WhatsApp</dt>
        <dd>${
          whatsappHref
            ? `<a href="${escapeHtml(whatsappHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(shop.whatsappNumber)} &nearr;</a>`
            : escapeHtml(shop.whatsappNumber || "Not listed")
        }</dd>
        <dt>Email</dt>
        <dd>${escapeHtml(shop.contactInfo?.email || "Not listed")}</dd>
        <dt>Website</dt>
        <dd>${
          website
            ? `<a href="${escapeHtml(website)}" target="_blank" rel="noopener noreferrer">${escapeHtml(website)} &nearr;</a>`
            : "Not listed"
        }</dd>
        <dt>GSTIN / Reg ID</dt>
        <dd>${
          shop.businessRegistrationNumber
            ? `<code>${escapeHtml(shop.businessRegistrationNumber)}</code>`
            : '<span style="color:var(--text-muted);">Not provided (optional)</span>'
        }</dd>
      </dl>
    </div>

    <div class="detail-section">
      <h3>Business Opening Hours</h3>
      <dl class="detail-kv">${hoursRows}</dl>
    </div>

    <div class="detail-section">
      <h3>Audit Metadata</h3>
      <dl class="detail-kv">
        <dt>Shop ID</dt>
        <dd><code>${escapeHtml(shop.id)}</code></dd>
        <dt>Owner UID</dt>
        <dd><code>${escapeHtml(shop.ownerId || "—")}</code></dd>
        <dt>Active Flag</dt>
        <dd>${shop.active ? '<span class="badge badge-success">Active</span>' : '<span class="badge badge-neutral">Inactive</span>'}</dd>
        <dt>Submitted At</dt>
        <dd>${escapeHtml(formatTimestamp(shop.verificationSubmittedAt))}</dd>
        <dt>Created At</dt>
        <dd>${escapeHtml(formatTimestamp(shop.createdAt))}</dd>
        <dt>Updated At</dt>
        <dd>${escapeHtml(formatTimestamp(shop.updatedAt))}</dd>
      </dl>
    </div>
  `;

  const disabledAttr = isBusy ? "disabled" : "";
  const footerBtns = [];
  if (shop.verificationStatus !== "VERIFIED") {
    footerBtns.push(
      `<button type="button" class="btn btn-success" data-drawer-action="approve" data-shop-id="${escapeHtml(shop.id)}" ${disabledAttr}>
        ${shop.verificationStatus === "SUSPENDED" ? "Restore &amp; Verify" : "Approve &amp; Verify"}
      </button>`
    );
  }
  if (shop.verificationStatus !== "REJECTED") {
    footerBtns.push(
      `<button type="button" class="btn btn-danger-soft" data-drawer-action="reject" data-shop-id="${escapeHtml(shop.id)}" ${disabledAttr}>
        Reject with Reason
      </button>`
    );
  }
  if (shop.verificationStatus !== "SUSPENDED") {
    footerBtns.push(
      `<button type="button" class="btn btn-warning-soft" data-drawer-action="suspend" data-shop-id="${escapeHtml(shop.id)}" ${disabledAttr}>
        Suspend Shop
      </button>`
    );
  }
  dom.drawerFooter.innerHTML = footerBtns.join("");
}

function findDayHours(businessHours, dayName) {
  if (!businessHours || typeof businessHours !== "object") return null;
  const lower = dayName.toLowerCase();
  const short = lower.slice(0, 3);
  for (const [k, v] of Object.entries(businessHours)) {
    const norm = k.trim().toLowerCase();
    if (norm === lower || norm === short) return v;
  }
  return null;
}

/* ==========================================================================
   Reject / Suspend Modal
   ========================================================================== */

function openReasonModal(shopId, targetStatus) {
  const shop = state.shops.find((s) => s.id === shopId);
  if (!shop) return;

  state.reasonAction = {
    shopId,
    shopName: shop.name || shop.id,
    targetStatus
  };

  const isSuspend = targetStatus === "SUSPENDED";
  dom.reasonModalTitle.textContent = isSuspend ? "Suspend Storefront" : "Reject Verification Request";
  dom.reasonModalSubtitle.textContent = isSuspend
    ? `Select or write a reason for suspending "${shop.name || shop.id}". The shop will be hidden from NearZing shoppers immediately.`
    : `Select or write a clear reason for rejecting "${shop.name || shop.id}". The business owner will see this note in NearZing Partner so they can fix it and resubmit.`;

  dom.confirmReasonBtn.textContent = isSuspend ? "Confirm Suspend" : "Confirm Reject";
  dom.reasonTextarea.value = shop.verificationNote || "";
  dom.reasonError.style.display = "none";

  const chips = isSuspend ? SUSPEND_CHIPS : REJECT_CHIPS;
  dom.reasonChips.innerHTML = chips
    .map((chip) => `<button type="button" class="chip-btn" data-chip="${escapeHtml(chip)}">${escapeHtml(chip)}</button>`)
    .join("");

  dom.reasonModalBackdrop.classList.add("open");
  dom.reasonTextarea.focus();
}

function closeReasonModal() {
  state.reasonAction = null;
  dom.reasonModalBackdrop.classList.remove("open");
}

/* ==========================================================================
   Event Wiring
   ========================================================================== */

function wireEvents() {
  // Theme switcher
  if (dom.themeToggle) {
    dom.themeToggle.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme") || "dark";
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("nz-theme", next);
    });
  }

  // Login form
  dom.loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    dom.loginError.style.display = "none";

    if (isFirebasePlaceholderConfig(firebaseConfig) || !auth) {
      dom.loginError.textContent =
        "Firebase Web Config is not set yet. Update web/firebase-config.js with your project credentials first.";
      dom.loginError.style.display = "block";
      return;
    }

    const email = dom.loginEmail.value.trim();
    const password = dom.loginPassword.value;
    if (!email || !password) {
      dom.loginError.textContent = "Please enter both your admin email and password.";
      dom.loginError.style.display = "block";
      return;
    }

    dom.loginSubmitBtn.disabled = true;
    dom.loginSubmitBtn.textContent = "Signing in...";

    try {
      await signInWithEmailAndPassword(auth, email, password);
      dom.loginPassword.value = "";
    } catch (err) {
      dom.loginError.textContent = friendlyFirebaseError(err);
      dom.loginError.style.display = "block";
    } finally {
      dom.loginSubmitBtn.disabled = false;
      dom.loginSubmitBtn.textContent = "Sign In to Moderation Console";
    }
  });

  // Sign out buttons
  const handleSignOut = async () => {
    if (!auth) return;
    try {
      await signOut(auth);
      state.shops = [];
      state.isAdmin = false;
      closeInspectDrawer();
      closeReasonModal();
      showToast("Signed out cleanly.", "info");
    } catch (err) {
      showToast(friendlyFirebaseError(err), "error");
    }
  };
  dom.signOutBtn.addEventListener("click", handleSignOut);
  dom.deniedSignOutBtn.addEventListener("click", handleSignOut);

  // Copy UID & Re-check Admin
  dom.copyUidBtn.addEventListener("click", () => {
    const uid = state.user?.uid || "";
    if (!uid) return;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(uid).then(
        () => showToast("UID copied to clipboard.", "success"),
        () => showToast("Copy the UID manually from the box.", "warning")
      );
    }
  });

  dom.retryAdminBtn.addEventListener("click", async () => {
    if (!state.user) return;
    showView("loading");
    await evaluateSignedInUser(state.user);
  });

  // Refresh, Filters, KPI cards, Search
  dom.refreshBtn.addEventListener("click", () => loadShops());

  dom.filterTabs.addEventListener("click", (e) => {
    const btn = e.target.closest(".tab-btn");
    if (!btn || !btn.dataset.filter) return;
    state.activeFilter = btn.dataset.filter;
    renderDashboard();
  });

  dom.kpiGrid.addEventListener("click", (e) => {
    const card = e.target.closest(".kpi-card");
    if (!card || !card.dataset.filter) return;
    state.activeFilter = card.dataset.filter;
    renderDashboard();
  });

  dom.searchInput.addEventListener("input", (e) => {
    state.searchQuery = e.target.value || "";
    renderDashboard();
  });

  // Shop card actions (delegated)
  dom.shopGrid.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const shopId = btn.dataset.shopId;
    if (!shopId) return;

    if (action === "inspect") {
      openInspectDrawer(shopId);
    } else if (action === "approve") {
      moderateShop(shopId, "VERIFIED", "");
    } else if (action === "reject") {
      openReasonModal(shopId, "REJECTED");
    } else if (action === "suspend") {
      openReasonModal(shopId, "SUSPENDED");
    }
  });

  // Drawer actions & closing
  dom.drawerFooter.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-drawer-action]");
    if (!btn) return;
    const action = btn.dataset.drawerAction;
    const shopId = btn.dataset.shopId;
    if (!shopId) return;

    if (action === "approve") {
      moderateShop(shopId, "VERIFIED", "");
    } else if (action === "reject") {
      openReasonModal(shopId, "REJECTED");
    } else if (action === "suspend") {
      openReasonModal(shopId, "SUSPENDED");
    }
  });

  dom.closeDrawerBtn.addEventListener("click", closeInspectDrawer);
  dom.inspectDrawerBackdrop.addEventListener("click", (e) => {
    if (e.target === dom.inspectDrawerBackdrop) closeInspectDrawer();
  });

  // Reason modal chips, confirm, closing
  dom.reasonChips.addEventListener("click", (e) => {
    const chipBtn = e.target.closest(".chip-btn");
    if (!chipBtn) return;
    const text = chipBtn.dataset.chip || "";
    dom.reasonChips.querySelectorAll(".chip-btn").forEach((b) => b.classList.remove("selected"));
    chipBtn.classList.add("selected");
    dom.reasonTextarea.value = text;
    dom.reasonError.style.display = "none";
  });

  dom.confirmReasonBtn.addEventListener("click", async () => {
    if (!state.reasonAction) return;
    const reason = dom.reasonTextarea.value.trim();
    if (reason.length < 4) {
      dom.reasonError.textContent = "Please choose a quick-pick chip or enter a clear reason (at least 4 characters).";
      dom.reasonError.style.display = "block";
      dom.reasonTextarea.focus();
      return;
    }

    const { shopId, targetStatus } = state.reasonAction;
    closeReasonModal();
    await moderateShop(shopId, targetStatus, reason);
  });

  dom.closeReasonModalBtn.addEventListener("click", closeReasonModal);
  dom.cancelReasonBtn.addEventListener("click", closeReasonModal);
  dom.reasonModalBackdrop.addEventListener("click", (e) => {
    if (e.target === dom.reasonModalBackdrop) closeReasonModal();
  });

  // Escape key closes modals/drawer
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (dom.reasonModalBackdrop.classList.contains("open")) {
      closeReasonModal();
    } else if (dom.inspectDrawerBackdrop.classList.contains("open")) {
      closeInspectDrawer();
    }
  });
}

/* ==========================================================================
   Bootstrap
   ========================================================================== */

async function evaluateSignedInUser(user) {
  state.user = user;
  if (!user) {
    state.isAdmin = false;
    dom.adminUserChip.style.display = "none";
    dom.signOutBtn.style.display = "none";
    showView("login");
    return;
  }

  dom.adminUserChip.textContent = user.email || user.uid;
  dom.adminUserChip.style.display = "inline-flex";
  dom.signOutBtn.style.display = "inline-flex";

  const allowed = await checkIsAdmin(user);
  state.isAdmin = allowed;

  if (!allowed) {
    dom.deniedEmail.textContent = user.email || "(no email)";
    dom.deniedUid.textContent = user.uid;
    showView("denied");
    return;
  }

  showView("dashboard");
  await loadShops();
}

function init() {
  wireEvents();

  if (isFirebasePlaceholderConfig(firebaseConfig)) {
    dom.configWarningBanner.style.display = "block";
    showView("login");
    return;
  }

  try {
    const app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = getFirestore(app);

    onAuthStateChanged(auth, (user) => {
      evaluateSignedInUser(user);
    });
  } catch (err) {
    dom.configWarningBanner.style.display = "block";
    dom.configWarningBanner.textContent = `Firebase initialization failed: ${friendlyFirebaseError(err)}`;
    showView("login");
  }
}

init();
