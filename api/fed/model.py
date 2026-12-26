import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
from shared_chorus import connect, respond  # noqa: E402


class handler(BaseHTTPRequestHandler):
    def do_GET(self):
        try:
            chorus = connect()
            if not chorus:
                return respond(self, 503, {"error": "No database"})
            # The network keeps this for five minutes, so visits rarely wake the database.
            respond(self, 200, chorus.getModel(), "public, max-age=0, s-maxage=300")
        except (OSError, ValueError, KeyError, IndexError) as error:
            print("model failed:", type(error).__name__)
            respond(self, 503, {"error": "The shared model is not available"})
