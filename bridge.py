"""Serve the tablet editor (Next.js static export in out/) and keep the latest pattern for Rhino.

Two ways to run it:
- Inside Rhino: grasshopper_receiver.py imports this module and calls start(); the server
  lives as long as Rhino and the component reads the pattern straight from memory.
- Standalone (testing without Rhino): python3 bridge.py [--bind 0.0.0.0]
"""
import argparse
import hmac
import ipaddress
import json
import math
import mimetypes
import os
import secrets
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

SITE = Path(__file__).resolve().with_name("out")
CODE_FILE = Path(__file__).resolve().with_name(".pairing-code")
LOCAL_HOSTS = {"127.0.0.1", "localhost", "[::1]"}
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("text/javascript", ".mjs")
mimetypes.add_type("application/wasm", ".wasm")
mimetypes.add_type("application/octet-stream", ".onnx")
MAX_BYTES = 2_000_000
MAX_POINTS = 30_000
WRITE_KEY = ""
TABLET_HOST = None
lock = threading.Lock()
latest = None
# Callbacks run (on the server thread) whenever a new pattern arrives, keyed by owner id.
listeners = {}


def load_code(renew):
    """Reuse the saved pairing code so it survives restarts; --new-code makes a fresh one."""
    if not renew:
        try:
            code = CODE_FILE.read_text().strip()
            if len(code) >= 8:
                return code
        except OSError:
            pass
    code = secrets.token_urlsafe(9)
    try:
        fd = os.open(CODE_FILE, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
        with os.fdopen(fd, "w") as f:
            f.write(code + "\n")
    except OSError:
        print("Could not save the pairing code; it will change on restart.", flush=True)
    return code


def lan_ip():
    """Best guess at this computer's address on the local network (no packets are sent)."""
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        try:
            probe.connect(("10.255.255.255", 1))
            return probe.getsockname()[0]
        except OSError:
            return None


# Must match MARKERS in lib/pattern.ts; the index is the marker id and the Grasshopper branch.
MARKERS = ["White", "Gold", "Silver", "Bronze", "Red", "Blue", "Green", "Black"]


def valid_strokes(strokes, budget):
    """Check a list of strokes of normalized [x, y] points; return how many points it used."""
    if not isinstance(strokes, list) or not strokes:
        raise ValueError("Each layer needs strokes")
    count = 0
    for stroke in strokes:
        if not isinstance(stroke, list) or not stroke:
            raise ValueError("Each stroke must contain points")
        count += len(stroke)
        if count > budget:
            raise ValueError("Pattern exceeds 30,000 points")
        for point in stroke:
            if not isinstance(point, list) or len(point) != 2 or any(
                type(v) not in (int, float) or not 0 <= v <= 1 for v in point
            ):
                raise ValueError("Expected normalized [x, y] coordinates")
    return count


def validate(data):
    """Accept schema 2 (one layer per marker) or schema 1 (a single black layer).

    Optional `aspect` (width/height): photo patterns keep these proportions on the bottle.
    Optional `size` ([width, height] in mm): the pattern is drawn at exactly this size (Legibility).
    """
    if not isinstance(data, dict) or data.get("schema") not in (1, 2):
        raise ValueError("Unsupported pattern schema")
    center = data.get("center")
    if not isinstance(center, (int, float)) or not math.isfinite(center) or not 0 <= center <= 1:
        raise ValueError("Invalid height")
    raw = [{"marker": MARKERS.index("Black"), "strokes": data.get("strokes")}] if data["schema"] == 1 else data.get("layers")
    if not isinstance(raw, list) or not 0 < len(raw) <= len(MARKERS):
        raise ValueError("Invalid layers")
    layers, seen, budget = [], set(), MAX_POINTS
    for layer in raw:
        marker = layer.get("marker") if isinstance(layer, dict) else None
        if type(marker) is not int or not 0 <= marker < len(MARKERS) or marker in seen:
            raise ValueError("Invalid marker")
        seen.add(marker)
        budget -= valid_strokes(layer.get("strokes"), budget)
        layers.append({"marker": marker, "name": MARKERS[marker], "strokes": layer["strokes"]})
    layers.sort(key=lambda layer: layer["marker"])
    pattern = {"schema": 2, "center": center, "layers": layers}
    aspect = data.get("aspect")
    if aspect is not None:
        if type(aspect) not in (int, float) or not math.isfinite(aspect) or not 0.05 <= aspect <= 20:
            raise ValueError("Invalid aspect")
        pattern["aspect"] = aspect
    size = data.get("size")
    if size is not None:
        if (not isinstance(size, list) or len(size) != 2
                or any(type(v) not in (int, float) or not math.isfinite(v) or not 1 <= v <= 2000 for v in size)):
            raise ValueError("Invalid size")
        pattern["size"] = [float(v) for v in size]
    return pattern


def static_file(path):
    """Resolve a URL path to a file inside out/, trying Next.js export names."""
    rel = unquote(path).lstrip("/")
    for name in (rel or "index.html", rel + ".html", rel.rstrip("/") + "/index.html"):
        candidate = (SITE / name).resolve()
        if candidate.is_file() and SITE in candidate.parents:
            return candidate
    return None


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, data, kind="application/json"):
        body = data if isinstance(data, bytes) else json.dumps(data, separators=(",", ":")).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def is_local(self):
        """Loopback client AND a loopback Host header (blocks DNS-rebinding pages)."""
        host = self.headers.get("Host") or ""
        host = host.split("]")[0] + "]" if host.startswith("[") else host.rsplit(":", 1)[0]
        return ipaddress.ip_address(self.client_address[0]).is_loopback and host.lower() in LOCAL_HOSTS

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/pattern":
            if not self.is_local():
                return self.reply(403, {"error": "Read on the Rhino computer via 127.0.0.1"})
            with lock:
                pattern = latest
            return self.reply(200, {"pattern": pattern})
        if path == "/api/pairing":
            if not self.is_local():
                return self.reply(403, {"error": "Open the editor on the studio computer to see the code."})
            port = self.server.server_address[1]
            tablet = f"http://{TABLET_HOST}:{port}/#code={WRITE_KEY}" if TABLET_HOST else None
            return self.reply(200, {"code": WRITE_KEY, "tabletUrl": tablet})
        if not SITE.is_dir():
            return self.reply(503, {"error": "Editor not built. Run `npm install` and `npm run build` first."})
        found = static_file(path)
        if found is None:
            return self.reply(404, {"error": "Not found"})
        kind = mimetypes.guess_type(found.name)[0] or "application/octet-stream"
        if kind.startswith("text/"):
            kind += "; charset=utf-8"
        self.reply(200, found.read_bytes(), kind)

    def do_POST(self):
        global latest
        if urlsplit(self.path).path != "/api/pattern":
            return self.reply(404, {"error": "Not found"})
        supplied = self.headers.get("X-Pattern-Key", "").encode()
        if not hmac.compare_digest(supplied, WRITE_KEY.encode()):
            return self.reply(403, {"error": "Check the pairing code shown on the studio computer."})
        if self.headers.get_content_type() != "application/json":
            return self.reply(415, {"error": "Expected application/json"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= MAX_BYTES:
                return self.reply(413, {"error": "Pattern payload is too large or empty"})
            self.connection.settimeout(5)
            pattern = validate(json.loads(self.rfile.read(size)))
        except ValueError as error:
            # e.g. "Unsupported pattern schema" means this bridge is older than the editor: restart Rhino.
            return self.reply(400, {"error": f"Invalid pattern ({error}). If this keeps happening, restart Rhino."})
        except (OverflowError, OSError, RecursionError):
            return self.reply(400, {"error": "Invalid pattern. Try sending a simpler drawing."})
        with lock:
            pattern["version"] = latest["version"] + 1 if latest else 1
            latest = pattern
        self.reply(201, {"version": pattern["version"]})
        for notify in list(listeners.values()):
            try:
                notify(pattern)
            except Exception:
                pass

    def log_message(self, *args):
        pass  # keep Rhino's console quiet


def get_latest():
    with lock:
        return latest


def info(port):
    """Addresses and code to show the person running the bridge."""
    return {
        "code": WRITE_KEY,
        "editor": f"http://127.0.0.1:{port}/",
        "tablet": f"http://{TABLET_HOST}:{port}/" if TABLET_HOST else None,
    }


def start(bind="0.0.0.0", port=8765, host=None, new_code=False):
    """Start serving on a background thread and return the server (call .shutdown() to stop)."""
    global WRITE_KEY, TABLET_HOST
    WRITE_KEY = load_code(new_code)
    TABLET_HOST = (host or lan_ip()) if bind not in ("127.0.0.1", "localhost", "::1") else None
    server = ThreadingHTTPServer((bind, port), Handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, name="bottle-pattern-bridge", daemon=True).start()
    return server


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--bind", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--host", help="Address tablets use to reach this computer (default: detected LAN IP)")
    parser.add_argument("--new-code", action="store_true", help="Replace the saved pairing code")
    args = parser.parse_args()
    server = start(args.bind, args.port, args.host, args.new_code)
    details = info(args.port)
    print(f"Editor (this computer): {details['editor']}  <- shows the pairing code and a QR for tablets", flush=True)
    print(f"Rhino API: http://127.0.0.1:{args.port}/api/pattern", flush=True)
    if details["tablet"]:
        print(f"Tablet: {details['tablet']}", flush=True)
    else:
        print("Tablets can't connect: start with --bind 0.0.0.0 to allow them.", flush=True)
    print(f"Pairing code: {details['code']}", flush=True)
    try:
        threading.Event().wait()
    except KeyboardInterrupt:
        server.shutdown()


if __name__ == "__main__":
    main()
