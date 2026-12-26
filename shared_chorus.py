"""Shared Chorus for serverless hosts, where nothing in memory survives.

The model and the waiting updates live in a Neon Postgres database, reached over
HTTPS so no driver is needed. The learning rule is the one in federated.py. This
file adds what a public endpoint needs, which is limits on each visitor and on
how far the model can move from the weights it shipped with.
"""
import hashlib
import hmac
import json
import math
import os
import time
import urllib.error
import urllib.parse
import urllib.request

from federated import FederatedServer, decode, encode, trimmedMean

ROOT = os.path.dirname(os.path.abspath(__file__))
SEED = os.path.join(ROOT, "static", "exodus", "models", "chorus.json")

PER_ROUND = 10           # updates combined at a time
PER_VISITOR_ROUND = 2    # no more than the trimmed mean discards on each side
PER_VISITOR_DAY = 40
PER_DAY = 5000           # over all visitors, to stay inside a free database
MAX_DRIFT = 9.0          # half the length of the shipped weights
LEARNING_RATE = 0.7

SCHEMA = [
    """CREATE TABLE IF NOT EXISTS chorus_model (
        id int PRIMARY KEY, round int NOT NULL, updates int NOT NULL, weights text NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS chorus_updates (
        id bigserial PRIMARY KEY, who text NOT NULL, delta text NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS chorus_visits (
        day int NOT NULL, who text NOT NULL, count int NOT NULL, PRIMARY KEY (day, who))""",
    # Counting and inserting under one lock, in a function so that the count sees
    # what the previous holder wrote. Parallel requests cannot both take a
    # visitor's last place.
    """CREATE OR REPLACE FUNCTION chorus_add(visitor text, change text, most int) RETURNS boolean
       LANGUAGE plpgsql VOLATILE AS $$
       BEGIN
         PERFORM pg_advisory_xact_lock(7041);
         IF (SELECT count(*) FROM chorus_updates WHERE who = visitor) >= most THEN RETURN false; END IF;
         INSERT INTO chorus_updates (who, delta) VALUES (visitor, change);
         RETURN true;
       END $$""",
]


class Busy(Exception):
    """The visitor, or everyone together, has reached a limit."""


class Database:
    def __init__(self, url):
        self.url = url
        host = urllib.parse.urlsplit(url).hostname
        # Neon answers SQL over HTTPS on the api host of the database's region.
        self.endpoint = os.environ.get("CHORUS_SQL_ENDPOINT") or "https://api." + host.split(".", 1)[1] + "/sql"

    def run(self, query, *params):
        body = json.dumps({"query": query, "params": [str(p) for p in params]}).encode()
        request = urllib.request.Request(self.endpoint, body, {
            "Content-Type": "application/json", "Neon-Connection-String": self.url,
            "Neon-Raw-Text-Output": "true", "Neon-Array-Mode": "true"})
        with urllib.request.urlopen(request, timeout=8) as reply:
            return json.load(reply)["rows"]


class SharedChorus:
    def __init__(self, database, secret):
        self.database, self.secret = database, secret.encode()
        with open(SEED) as file:
            data = json.load(file)
        self.sizes, self.seedText = data["sizes"], data["weights"]
        self.count = sum((a + 1) * b for a, b in zip(self.sizes, self.sizes[1:]))
        self.seed = decode(self.seedText, self.count)

    def create(self):
        for statement in SCHEMA:
            self.database.run(statement)
        self.database.run("INSERT INTO chorus_model VALUES (1, 0, 0, $1) ON CONFLICT DO NOTHING", self.seedText)

    def load(self):
        query = "SELECT round, updates, weights FROM chorus_model WHERE id = 1"
        try:
            rows = self.database.run(query)
        except urllib.error.HTTPError as error:
            # 42P01 is Postgres for a missing table, so this is the first visit.
            if b"42P01" not in error.read():
                raise
            rows = []
        if not rows:
            self.create()
            rows = self.database.run(query)
        return int(rows[0][0]), int(rows[0][1]), rows[0][2]

    def getModel(self):
        number, updates, weights = self.load()
        return {"sizes": self.sizes, "round": number, "updates": updates, "weights": weights}

    def visitor(self, address, day):
        """A keyed hash that changes daily, so addresses are never stored."""
        return hmac.new(self.secret, f"{day} {address}".encode(), hashlib.sha256).hexdigest()[:24]

    def submit(self, update, address):
        if not isinstance(update, dict) or type(update.get("round")) is not int:
            raise ValueError("invalid update")
        delta = decode(update.get("delta"), self.count)
        norm = math.sqrt(sum(v * v for v in delta))
        scale = min(1, FederatedServer.MAX_NORM / norm) if norm else 1

        day = int(time.time() // 86400)
        who = self.visitor(address, day)
        number, updates, weights = self.load()
        age = number - update["round"]
        if age < 0 or age > FederatedServer.MAX_STALENESS:
            raise ValueError("stale round")
        self.countVisit(day, who)

        scale /= math.sqrt(1 + age)
        added = self.database.run("SELECT chorus_add($1, $2, $3::int)",
                                  who, encode([v * scale for v in delta]), PER_VISITOR_ROUND)
        if added[0][0] != "t":
            raise Busy("waiting for other players")
        return self.aggregate(number, updates, weights)

    def countVisit(self, day, who):
        rows = self.database.run(
            """INSERT INTO chorus_visits VALUES ($1::int, $2, 1), ($1::int, 'all', 1)
               ON CONFLICT (day, who) DO UPDATE SET count = chorus_visits.count + 1
               RETURNING who, count""", day, who)
        counts = {name: int(count) for name, count in rows}
        if counts[who] == 1:
            self.database.run("DELETE FROM chorus_visits WHERE day < $1::int", day)
        if counts[who] > PER_VISITOR_DAY or counts["all"] > PER_DAY:
            raise Busy("daily limit reached")

    def aggregate(self, number, updates, weights):
        rows = self.database.run("SELECT id, delta FROM chorus_updates ORDER BY id LIMIT $1::int", PER_ROUND)
        if len(rows) < PER_ROUND:
            return {"round": number, "updates": updates + len(rows), "pending": len(rows)}
        step = trimmedMean([decode(row[1], self.count) for row in rows], FederatedServer.TRIM)
        # Never further from the shipped weights than MAX_DRIFT, however long a
        # patient group of visitors pushes in one direction.
        drift = [w + LEARNING_RATE * s - o for w, s, o in zip(decode(weights, self.count), step, self.seed)]
        length = math.sqrt(sum(v * v for v in drift))
        scale = min(1, MAX_DRIFT / length) if length else 1
        merged = encode([o + v * scale for o, v in zip(self.seed, drift)])
        ids = "{" + ",".join(str(int(row[0])) for row in rows) + "}"
        # If another request has already closed this round, both parts do nothing.
        moved = self.database.run(
            """WITH moved AS (UPDATE chorus_model SET round = round + 1, updates = updates + $1::int, weights = $2
                              WHERE id = 1 AND round = $3::int RETURNING round, updates),
                    used AS (DELETE FROM chorus_updates WHERE id = ANY($4::bigint[]) AND EXISTS (SELECT 1 FROM moved))
               SELECT round, updates FROM moved""", len(rows), merged, number, ids)
        if not moved:
            return {"round": number, "updates": updates, "pending": len(rows)}
        return {"round": int(moved[0][0]), "updates": int(moved[0][1]), "pending": 0}


def connect():
    """The shared Chorus for this deployment, or None if it has no database."""
    url = os.environ.get("CHORUS_DATABASE_URL")
    return SharedChorus(Database(url), url) if url else None


def respond(handler, status, body, cache="no-store"):
    data = json.dumps(body).encode()
    handler.send_response(status)
    handler.send_header("Content-Type", "application/json")
    handler.send_header("Content-Length", str(len(data)))
    handler.send_header("Cache-Control", cache)
    handler.end_headers()
    handler.wfile.write(data)
