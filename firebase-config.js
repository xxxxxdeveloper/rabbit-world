import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import { getAuth, GoogleAuthProvider } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  query,
  where,
  limit,
  getDocs,
  getDocsFromServer
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyDk3n11QGRhfLUxd9kUth7Sh1VGwdxPGHA",
  authDomain: "rabbit-world-391f1.firebaseapp.com",
  projectId: "rabbit-world-391f1",
  storageBucket: "rabbit-world-391f1.firebasestorage.app",
  messagingSenderId: "166754369346",
  appId: "1:166754369346:web:ffb4a9e61a1ef89b2a92db",
  measurementId: "G-TELCJ8ZXWP"
};

// อีเมลเจ้าของฟาร์ม (ใช้แสดงสถานะในหน้า UI; สิทธิ์จริงถูกบังคับใช้ฝั่งเซิร์ฟเวอร์ใน firestore.rules)
export const FARM_ADMIN_EMAILS = ["xxxxx.developer@gmail.com"];

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

/**
 * โหลดข้อมูลกระต่ายจากทั้ง Firestore (public) และ rabbits.json (fallback/meta)
 * หากมี id ซ้ำกัน ให้ข้อมูลจาก Firestore ทับข้อมูลใน rabbits.json
 */
export async function loadRabbitsMerged({ includePrivate = false } = {}) {
  let meta = {
    farm_id: "sarn-fun",
    default_breed_fallback: "MU mix unknow",
    breed_enum: {}
  };
  let staticItems = [];

  try {
    const res = await fetch(`./rabbits.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        staticItems = data;
      } else if (data && typeof data === "object") {
        meta = { ...meta, ...(data.meta || {}) };
        staticItems = Array.isArray(data.items) ? data.items : [];
      }
    }
  } catch (_) {}

  let firestoreItems = [];
  let firestoreOk = false;
  let firestoreError = null;

  try {
    const colRef = collection(db, "rabbits");
    const q = includePrivate
      ? colRef
      : query(colRef, where("visibility", "==", "public"));
    const snap = await getDocs(q);
    firestoreItems = snap.docs.map((d) => ({ ...d.data(), id: d.data().id || d.id }));
    firestoreOk = true;
  } catch (err) {
    firestoreError = err;
  }

  // รวมรายการโดยให้ Firestore เป็นข้อมูลล่าสุดถ้ามี id ตรงกัน
  const byId = new Map();
  for (const item of staticItems) {
    if (!includePrivate && item.visibility && item.visibility !== "public") continue;
    const key = String(item.id || item.rabbit_id || "").trim();
    if (key) byId.set(key, { ...item, _origin: "json" });
  }
  for (const item of firestoreItems) {
    const key = String(item.id || item.rabbit_id || "").trim();
    if (key) byId.set(key, { ...item, _origin: "firestore" });
  }

  const items = [...byId.values()].sort((a, b) =>
    String(a.rabbit_id || a.id || "").localeCompare(String(b.rabbit_id || b.id || ""), undefined, { numeric: true })
  );

  return {
    meta,
    items,
    firestoreOk,
    firestoreCount: firestoreItems.length,
    staticCount: staticItems.length,
    firestoreError
  };
}

let cachedStaticMeta = null;

async function loadStaticMetaOnce() {
  if (cachedStaticMeta) return cachedStaticMeta;
  let meta = {
    farm_id: "sarn-fun",
    default_breed_fallback: "MU mix unknow",
    breed_enum: {}
  };
  try {
    const res = await fetch(`./rabbits.json?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) {
      const data = await res.json();
      if (data && typeof data === "object" && !Array.isArray(data) && data.meta) {
        meta = { ...meta, ...data.meta };
      }
    }
  } catch (_) {}
  cachedStaticMeta = meta;
  return cachedStaticMeta;
}

/**
 * Targeted single-record microchip lookup adapter (Online-First, Server-Authoritative).
 * Queries Firestore by (visibility == "public" AND microchip == mc15) with limit(1).
 * Never silently falls back to a full-collection read or local rabbits.json identity data.
 * Returns structured status: "found" | "not_found" | "error" | "invalid".
 */
export async function lookupPublicRabbitByMicrochip(mc15) {
  const chip = String(mc15 ?? "").trim();
  if (!/^\d{15}$/.test(chip)) {
    return {
      status: "invalid",
      rabbit: null,
      meta: {},
      firestoreOk: false,
      targeted: false,
      error: null
    };
  }

  const meta = await loadStaticMetaOnce();

  try {
    const colRef = collection(db, "rabbits");
    const q = query(
      colRef,
      where("visibility", "==", "public"),
      where("microchip", "==", chip),
      limit(1)
    );
    const snap = await getDocsFromServer(q);
    if (snap.metadata && snap.metadata.fromCache) {
      const cacheErr = new Error("Offline cache result rejected for server-authoritative lookup.");
      cacheErr.code = "unavailable";
      throw cacheErr;
    }
    if (!snap.empty) {
      const d = snap.docs[0];
      return {
        status: "found",
        rabbit: { ...d.data(), id: d.data().id || d.id, _origin: "firestore" },
        meta,
        firestoreOk: true,
        targeted: true,
        error: null
      };
    }

    return {
      status: "not_found",
      rabbit: null,
      meta,
      firestoreOk: true,
      targeted: true,
      error: null
    };
  } catch (err) {
    return {
      status: "error",
      rabbit: null,
      meta,
      firestoreOk: false,
      targeted: true,
      error: err
    };
  }
}
