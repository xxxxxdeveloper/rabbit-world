"""
Generate ultra-lightweight 200x200 px black-and-white QR Code PNGs for ESP32 (CYD 240x320, no PSRAM).
Endpoint output: images/qrcode/{MICROCHIP}.png
Source: Merges live public Firestore `rabbits` collection + local `rabbits.json`.
"""
import json
import re
import urllib.error
import urllib.request
from pathlib import Path
from PIL import Image
import qrcode

PROJECT_ID = "rabbit-world-391f1"
FIRESTORE_QUERY_URL = (
    f"https://firestore.googleapis.com/v1/projects/{PROJECT_ID}"
    "/databases/(default)/documents:runQuery"
)
ESP32_QR_BASE_URL = "https://rabbitworld.click/search_rabbits.html?mc="
MICROCHIP_STRICT_RE = re.compile(r"^\d{15}$")
JSON_PATH = Path("rabbits.json")
OUT_DIR = Path("images") / "qrcode"
TARGET_SIZE = 200  # 200x200 px fits cleanly on 240x320 (Portrait) and 320x240 (Landscape)


def extract_strict_microchip15(raw: str) -> str:
    """Preserve Microchip ID as String and enforce strict 15-digit numeric format."""
    cleaned = re.sub(r"[\s-]+", "", str(raw or "").strip())
    return cleaned if MICROCHIP_STRICT_RE.fullmatch(cleaned) else ""


def parse_firestore_value(v: dict):
    if not isinstance(v, dict):
        return None
    if "stringValue" in v:
        return v["stringValue"]
    if "integerValue" in v:
        return int(v["integerValue"])
    if "doubleValue" in v:
        return float(v["doubleValue"])
    if "booleanValue" in v:
        return bool(v["booleanValue"])
    if "nullValue" in v:
        return None
    if "arrayValue" in v:
        return [parse_firestore_value(x) for x in v["arrayValue"].get("values", [])]
    if "mapValue" in v:
        return {k: parse_firestore_value(val) for k, val in v["mapValue"].get("fields", {}).items()}
    return None


def load_static_rabbits() -> list[dict]:
    if not JSON_PATH.exists():
        return []
    raw = json.loads(JSON_PATH.read_text(encoding="utf-8"))
    return raw.get("items", []) if isinstance(raw, dict) else (raw if isinstance(raw, list) else [])


def load_firestore_rabbits() -> tuple[list[dict], bool]:
    try:
        query_body = json.dumps({
            "structuredQuery": {
                "from": [{"collectionId": "rabbits"}],
                "where": {
                    "fieldFilter": {
                        "field": {"fieldPath": "visibility"},
                        "op": "EQUAL",
                        "value": {"stringValue": "public"},
                    }
                },
            }
        }).encode("utf-8")
        req = urllib.request.Request(
            FIRESTORE_QUERY_URL,
            data=query_body,
            method="POST",
            headers={"Content-Type": "application/json", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=10) as resp:
            rows = json.loads(resp.read().decode("utf-8"))
        items = []
        for row in rows if isinstance(rows, list) else []:
            doc = row.get("document")
            if not doc:
                continue
            fields = doc.get("fields", {})
            obj = {k: parse_firestore_value(v) for k, v in fields.items()}
            if not obj.get("id"):
                obj["id"] = doc.get("name", "").rsplit("/", 1)[-1]
            items.append(obj)
        return items, True
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError) as exc:
        print(f"WARN: Firestore fetch skipped ({exc}); using local rabbits.json only.")
        return [], False


def merge_rabbits(static_items: list[dict], fs_items: list[dict]) -> list[dict]:
    merged: dict[str, dict] = {}
    for item in static_items:
        key = str(item.get("id") or item.get("rabbit_id") or "").strip()
        if key:
            merged[key] = dict(item)
    for item in fs_items:
        key = str(item.get("id") or item.get("rabbit_id") or "").strip()
        if key:
            merged[key] = dict(item)
    return list(merged.values())


def resolve_esp32_qr_url(microchip_15: str) -> str:
    """Fixed ESP32 QR Format: https://rabbitworld.click/search_rabbits.html?mc={15-digit}"""
    if not MICROCHIP_STRICT_RE.fullmatch(microchip_15):
        raise ValueError(f"Invalid 15-digit microchip ID: {microchip_15!r}")
    return f"{ESP32_QR_BASE_URL}{microchip_15}"


def make_esp_qr_png(url: str, out_path: Path, size: int = TARGET_SIZE) -> int:
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_M,
        box_size=1,
        border=2,
    )
    qr.add_data(url)
    qr.make(fit=True)

    # Render crisp 1px-per-module image, then scale by integer factor onto exact 200x200 white canvas
    # (zero fractional-pixel distortion -> razor sharp modules for phone cameras scanning a 2.8" TFT)
    raw_img = qr.make_image(fill_color="black", back_color="white").convert("L")
    mod_w = raw_img.width
    scale = max(1, size // mod_w)
    scaled_w = mod_w * scale
    qr_sharp = raw_img.resize((scaled_w, scaled_w), resample=Image.Resampling.NEAREST)

    canvas = Image.new("L", (size, size), 255)
    offset = (size - scaled_w) // 2
    canvas.paste(qr_sharp, (offset, offset))

    out_path.parent.mkdir(parents=True, exist_ok=True)
    canvas.save(out_path, format="PNG", optimize=True)
    return out_path.stat().st_size


def main():
    static_items = load_static_rabbits()
    fs_items, fs_ok = load_firestore_rabbits()
    rabbits = merge_rabbits(static_items, fs_items)
    print(f"Loaded {len(rabbits)} rabbits (Firestore: {'OK, ' + str(len(fs_items)) + ' docs' if fs_ok else 'offline'}, JSON: {len(static_items)} items)")

    generated = 0
    for r in rabbits:
        chip = extract_strict_microchip15(r.get("microchip", ""))
        if not chip:
            print(f"SKIP: {r.get('id')} ({r.get('name')}) — missing or invalid 15-digit microchip")
            continue
        url = resolve_esp32_qr_url(chip)
        out_path = OUT_DIR / f"{chip}.png"
        size_bytes = make_esp_qr_png(url, out_path, TARGET_SIZE)
        generated += 1
        print(f"OK: {out_path} ({TARGET_SIZE}x{TARGET_SIZE} px, {size_bytes} bytes) -> {url}")

    print(f"\nDone: generated {generated} ESP32 QR PNG file(s) in {OUT_DIR}/")


if __name__ == "__main__":
    main()
