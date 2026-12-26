import json
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
from shared_chorus import Busy, connect, respond  # noqa: E402

MAX_BYTES = 64 * 1024


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        # Requiring JSON makes browsers refuse posts from other sites.
        if self.headers.get_content_type() != "application/json":
            return respond(self, 415, {"error": "Send JSON"})
        length = self.headers.get("Content-Length", "")
        if not length.isdigit() or int(length) > MAX_BYTES:
            return respond(self, 413, {"error": "Update too large"})
        try:
            chorus = connect()
            if not chorus:
                return respond(self, 503, {"error": "No database"})
            # Vercel sets this header itself, so a visitor cannot choose it.
            address = self.headers.get("x-real-ip") or "unknown"
            respond(self, 200, chorus.submit(json.loads(self.rfile.read(int(length))), address))
        except ValueError:
            respond(self, 400, {"error": "Invalid update"})
        except Busy as error:
            respond(self, 429, {"error": str(error)})
        except (OSError, KeyError, IndexError) as error:
            print("update failed:", type(error).__name__)
            respond(self, 503, {"error": "The shared model is not available"})
