"""Tests for the shared Chorus that runs on Vercel, against a real Postgres.

Needs the Postgres server programs and `pip install "psycopg[binary]"`.
Run with: python -m tests.test_shared_chorus
"""
import concurrent.futures
import glob
import http.server
import json
import math
import os
import shutil
import subprocess
import sys
import tempfile
import threading
import urllib.error
import urllib.request

try:
    import psycopg
except ImportError:
    sys.exit("SKIPPED: psycopg is not installed")

import shared_chorus as shared
from api.fed import model as modelRoute, update as updateRoute
from federated import decode, encode


class NeonStandIn(http.server.BaseHTTPRequestHandler):
    """Speaks just enough of Neon's SQL over HTTP."""
    dsn = None

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        assert self.headers["Neon-Connection-String"].startswith("postgresql://")
        try:
            with psycopg.connect(self.dsn, autocommit=True, cursor_factory=psycopg.RawCursor) as link:
                cursor = link.execute(body["query"], body["params"])
                rows = cursor.fetchall() if cursor.description else []
            text = lambda v: {True: "t", False: "f"}[v] if isinstance(v, bool) else str(v)
            status, reply = 200, {"rows": [[text(v) for v in row] for row in rows]}
        except psycopg.Error as error:
            status, reply = 400, {"message": str(error), "code": error.sqlstate}
        data = json.dumps(reply).encode()
        self.send_response(status)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def log_message(self, *args):
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 128


def serve(handler):
    server = Server(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return f"http://127.0.0.1:{server.server_port}"


def fresh():
    with psycopg.connect(NeonStandIn.dsn, autocommit=True) as link:
        link.execute("DROP TABLE IF EXISTS chorus_model, chorus_updates, chorus_visits")
        link.execute("DROP FUNCTION IF EXISTS chorus_add")
    return shared.connect()


def change(chorus, value):
    return {"round": chorus.load()[0], "delta": encode([value] * chorus.count)}


def rejects(kind, action):
    try:
        action()
    except kind:
        return True
    return False


def testFirstVisitCreatesTheShippedModel():
    chorus = fresh()
    assert chorus.getModel() == {"sizes": chorus.sizes, "round": 0, "updates": 0, "weights": chorus.seedText}


def testRoundMovesTheModelAndIsKept():
    chorus = fresh()
    for k in range(10):
        result = chorus.submit(change(chorus, 0.001), f"player {k}")
    assert result == {"round": 1, "updates": 10, "pending": 0}
    after = decode(shared.connect().getModel()["weights"], chorus.count)
    assert all(abs(a - s - 0.0007) < 1e-6 for a, s in zip(after, chorus.seed))


def testOneVisitorCannotFillARound():
    chorus = fresh()
    assert not rejects(shared.Busy, lambda: [chorus.submit(change(chorus, 9.0), "attacker") for k in range(2)])
    assert rejects(shared.Busy, lambda: chorus.submit(change(chorus, 9.0), "attacker"))
    for k in range(8):
        chorus.submit(change(chorus, 0.0), f"player {k}")
    number, _, weights = chorus.load()
    assert number == 1 and weights == chorus.seedText


def testDailyLimit():
    chorus = fresh()
    counts = {"ok": 0, "busy": 0}
    for k in range(shared.PER_VISITOR_DAY + 3):
        try:
            chorus.submit(change(chorus, 0.0), "eager")
            counts["ok"] += 1
        except shared.Busy:
            counts["busy"] += 1
    assert counts["ok"] == 2
    with psycopg.connect(NeonStandIn.dsn) as link:
        link.execute("DELETE FROM chorus_updates")
    assert rejects(shared.Busy, lambda: chorus.submit(change(chorus, 0.0), "eager"))


def testDriftIsBounded():
    chorus = fresh()
    keep, shared.PER_ROUND = shared.PER_ROUND, 1
    try:
        for k in range(20):
            chorus.submit(change(chorus, 5.0), f"crowd {k}")
    finally:
        shared.PER_ROUND = keep
    now = decode(chorus.load()[2], chorus.count)
    assert abs(math.dist(now, chorus.seed) - shared.MAX_DRIFT) < 1e-3


def testAddressesAreNotStored():
    chorus = fresh()
    chorus.submit(change(chorus, 0.0), "203.0.113.9")
    with psycopg.connect(NeonStandIn.dsn) as link:
        stored = str(link.execute("SELECT who FROM chorus_updates UNION SELECT who FROM chorus_visits").fetchall())
    assert "203.0.113" not in stored
    assert chorus.visitor("203.0.113.9", 1) != chorus.visitor("203.0.113.9", 2)


def testManyVisitorsAtOnce():
    chorus = fresh()
    chorus.getModel()
    update = change(chorus, 0.0)

    def send(k):
        try:
            return shared.connect().submit(update, f"player {k % 25}")["round"]
        except (shared.Busy, ValueError):
            return None

    with concurrent.futures.ThreadPoolExecutor(16) as pool:
        accepted = [r for r in pool.map(send, range(75)) if r is not None]
    number, updates, _ = chorus.load()
    with psycopg.connect(NeonStandIn.dsn) as link:
        waiting = link.execute("SELECT count(*) FROM chorus_updates").fetchone()[0]
        crowded = link.execute("SELECT count(*) FROM (SELECT who FROM chorus_updates GROUP BY who HAVING count(*) > 2) x").fetchone()[0]
    assert updates == number * 10 and number >= 3 and crowded == 0
    assert updates + waiting == len(accepted), (updates, waiting, len(accepted))


def ask(url, body=None, kind="application/json", **headers):
    request = urllib.request.Request(url, body, {"Content-Type": kind, "x-real-ip": "198.51.100.7", **headers})
    try:
        with urllib.request.urlopen(request) as reply:
            return reply.status, json.load(reply), reply.headers
    except urllib.error.HTTPError as error:
        return error.code, json.load(error), error.headers


def testRoutes():
    chorus = fresh()
    for route in (modelRoute, updateRoute):
        route.handler.log_message = lambda *args: None
    model, update = serve(modelRoute.handler), serve(updateRoute.handler)
    status, body, headers = ask(model)
    assert status == 200 and body["round"] == 0 and "s-maxage" in headers["Cache-Control"]
    good = json.dumps(change(chorus, 0.0)).encode()
    assert ask(update, good)[:2] == (200, {"round": 0, "updates": 1, "pending": 1})
    assert ask(update, good, "text/plain")[0] == 415
    assert ask(update, b"{")[0] == ask(update, b"[]")[0] == ask(update, b"\xff")[0] == 400
    assert ask(update, b"0" * 70000)[0] == 413
    ask(update, good)
    assert ask(update, good)[0] == 429
    url, os.environ["CHORUS_SQL_ENDPOINT"] = os.environ["CHORUS_SQL_ENDPOINT"], "http://127.0.0.1:9/sql"
    assert ask(model)[0] == ask(update, good)[0] == 503
    os.environ["CHORUS_SQL_ENDPOINT"] = url
    kept = os.environ.pop("CHORUS_DATABASE_URL")
    assert ask(model)[0] == ask(update, good)[0] == 503
    os.environ["CHORUS_DATABASE_URL"] = kept


def testEndpointAddress():
    endpoint = os.environ.pop("CHORUS_SQL_ENDPOINT")
    found = shared.Database("postgresql://u:p@ep-a-b-1-pooler.us-east-1.aws.neon.tech/db?sslmode=require").endpoint
    os.environ["CHORUS_SQL_ENDPOINT"] = endpoint
    assert found == "https://api.us-east-1.aws.neon.tech/sql"


if __name__ == "__main__":
    programs = sorted(glob.glob("/usr/lib/postgresql/*/bin")) or [os.path.dirname(shutil.which("initdb") or "")]
    if not programs[-1]:
        sys.exit("SKIPPED: Postgres is not installed")
    folder = tempfile.mkdtemp()
    asUser = []
    if os.geteuid() == 0:  # Postgres refuses to run as root
        shutil.chown(folder, "postgres")
        asUser = ["runuser", "-u", "postgres", "--"]
    data = os.path.join(folder, "data")
    control = os.path.join(programs[-1], "pg_ctl")
    quiet = {"stdout": subprocess.DEVNULL, "check": True, "cwd": folder}
    subprocess.run([*asUser, os.path.join(programs[-1], "initdb"), "-D", data, "-U", "tester", "-A", "trust", "-E", "UTF8", "--locale=C"], **quiet)
    subprocess.run([*asUser, control, "-D", data, "-w", "-l", os.path.join(folder, "log"),
                    "-o", f"-c listen_addresses='' -k {folder}", "start"], **quiet)
    try:
        NeonStandIn.dsn = f"host={folder} user=tester dbname=postgres"
        os.environ["CHORUS_SQL_ENDPOINT"] = serve(NeonStandIn) + "/sql"
        os.environ["CHORUS_DATABASE_URL"] = "postgresql://tester@stand.in/postgres"
        tests = [f for name, f in list(globals().items()) if name.startswith("test")]
        for test in tests:
            test()
            print("PASS:", test.__name__)
        print(f"\n{len(tests)} tests passed")
    finally:
        subprocess.run([*asUser, control, "-D", data, "-m", "immediate", "stop"], **quiet)
        shutil.rmtree(folder)
