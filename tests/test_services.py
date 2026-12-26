"""Tests for the federated learning server, the chat bridge and the new routes.

Run with: python -m tests.test_services
"""
import http.server
import json
import math
import os
import tempfile
import threading

os.environ.setdefault("EXODUS_FED_STATE", os.path.join(tempfile.mkdtemp(), "model.json"))

import chat
from federated import FederatedServer, decode, encode, trimmedMean
from main import app, federation

SEED = os.path.join(os.path.dirname(__file__), "..", "static", "exodus", "models", "chorus.json")


def makeServer(**options):
    return FederatedServer(SEED, **options)


def rejects(action):
    try:
        action()
    except ValueError:
        return True
    return False


def testEncodingRoundTrip():
    values = [0.5, -2.0, 0.0, 1.25]
    assert decode(encode(values), 4) == values
    assert rejects(lambda: decode(encode(values), 5))
    assert rejects(lambda: decode(encode([math.nan] * 4), 4))
    assert rejects(lambda: decode("!" * 24, 4))
    assert rejects(lambda: decode(None, 4))


def testTrimmedMeanIgnoresOutliers():
    honest = [[1.0, 2.0]] * 8
    assert trimmedMean(honest + [[1e6, -1e6], [1e6, -1e6]], 0.2) == [1.0, 2.0]


def testAggregationMovesTheModel():
    server = makeServer(updatesPerRound=3, learningRate=1.0)
    before = list(server.weights)
    delta = [0.001] * server.count
    for k in range(3):
        result = server.submit({"round": 0, "delta": encode(delta)})
    assert result == {"round": 1, "updates": 3, "pending": 0}
    assert all(abs(b + 0.001 - a) < 1e-6 for a, b in zip(server.weights, before))


def testPoisonedUpdateIsBounded():
    server = makeServer(updatesPerRound=5, learningRate=1.0)
    before = list(server.weights)
    server.submit({"round": 0, "delta": encode([1000.0] * server.count)})
    for k in range(4):
        server.submit({"round": 0, "delta": encode([0.0] * server.count)})
    assert max(abs(a - b) for a, b in zip(server.weights, before)) < 1e-9


def testBadUpdatesAreRejected():
    server = makeServer()
    good = encode([0.0] * server.count)
    for bad in [None, [], {}, {"round": 0}, {"round": True, "delta": good},
                {"round": 1, "delta": good}, {"round": 0, "delta": good[:-8]}]:
        assert rejects(lambda: server.submit(bad)), bad
    assert server.updates == 0


def testStateSurvivesRestart():
    path = os.path.join(tempfile.mkdtemp(), "nested", "model.json")
    server = makeServer(statePath=path, updatesPerRound=1)
    server.submit({"round": 0, "delta": encode([0.01] * server.count)})
    again = makeServer(statePath=path)
    assert again.round == 1 and again.updates == 1
    assert all(abs(a - b) < 1e-6 for a, b in zip(again.weights, server.weights))


def testUnwritableStateKeepsLearning():
    server = makeServer(statePath="/dev/null/model.json", updatesPerRound=1)
    assert server.submit({"round": 0, "delta": encode([0.0] * server.count)})["round"] == 1


def testRoutes():
    client = app.test_client()
    assert client.get("/").headers["Location"].endswith("/static/exodus/index.html")
    assert client.get("/?demo=1").headers["Location"].endswith("/classic?demo=1")
    assert client.get("/static/exodus/index.html").status_code == 200
    assert b"game-container" in client.get("/classic").data
    model = client.get("/api/fed/model").get_json()
    zero = encode([0.0] * federation.count)
    assert client.post("/api/fed/update", json={"round": model["round"], "delta": zero}).status_code == 200
    assert client.post("/api/fed/update", json={"round": 0, "delta": "x"}).status_code == 400
    assert client.post("/api/fed/update", data="x" * 70000).status_code == 413


def testChatWithoutModel():
    os.environ.pop("EXODUS_LLM_URL", None)
    client = app.test_client()
    assert client.get("/api/chat/status").get_json() == {"available": False}
    assert client.post("/api/chat", json={}).status_code == 503


def testChatThroughLocalModel():
    seen = []

    class FakeModel(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            seen.append(json.loads(self.rfile.read(int(self.headers["Content-Length"]))))
            body = json.dumps({"choices": [{"message": {"content": "Left hand first."}}]}).encode()
            self.send_response(200)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    server = http.server.HTTPServer(("127.0.0.1", 0), FakeModel)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    os.environ["EXODUS_LLM_URL"] = f"http://127.0.0.1:{server.server_port}/v1"
    try:
        client = app.test_client()
        good = {"system": "You are Vesper.", "messages": [{"role": "user", "content": "Hello"}]}
        assert client.post("/api/chat", json=good).get_json() == {"text": "Left hand first."}
        assert [m["role"] for m in seen[0]["messages"]] == ["system", "user"]
        for bad in [{}, {**good, "messages": []}, {**good, "messages": [{"role": "system", "content": "x"}]},
                    {**good, "system": "x" * 7000}]:
            assert client.post("/api/chat", json=bad).status_code == 400
        server.shutdown()
        server.server_close()
        assert client.post("/api/chat", json=good).status_code == 502
    finally:
        os.environ.pop("EXODUS_LLM_URL", None)


if __name__ == "__main__":
    tests = [f for name, f in list(globals().items()) if name.startswith("test")]
    for test in tests:
        test()
        print("PASS:", test.__name__)
    print(f"\n{len(tests)} tests passed")
