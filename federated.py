"""Server side of federated learning for the Chorus.

Clients send clipped, noised weight changes. Once enough have arrived they are
combined into the next global model with a coordinate-wise trimmed mean (Yin et
al. 2018), so a minority of hostile updates cannot steer it.
"""
import base64
import json
import math
import os
import struct
import threading


def decode(text, count):
    """Decode base64 little-endian float32 values and reject anything malformed."""
    if not isinstance(text, str) or len(text) != 4 * math.ceil(count * 4 / 3):
        raise ValueError("wrong size")
    raw = base64.b64decode(text, validate=True)
    if len(raw) != count * 4:
        raise ValueError("wrong size")
    values = struct.unpack(f"<{count}f", raw)
    if not all(math.isfinite(v) for v in values):
        raise ValueError("not finite")
    return list(values)


def encode(values):
    return base64.b64encode(struct.pack(f"<{len(values)}f", *values)).decode()


def trimmedMean(updates, trim):
    cut = int(len(updates) * trim)
    result = []
    for column in zip(*updates):
        kept = sorted(column)[cut:len(column) - cut]
        result.append(sum(kept) / len(kept))
    return result


class FederatedServer:
    MAX_NORM = 1.25      # clients clip to 1.0, and the noise adds a little
    TRIM = 0.2
    MAX_STALENESS = 5

    def __init__(self, seedPath, statePath=None, updatesPerRound=10, learningRate=0.7):
        self.statePath = statePath
        self.updatesPerRound = updatesPerRound
        self.learningRate = learningRate
        self.lock = threading.Lock()
        self.buffer = []
        source = statePath if statePath and os.path.exists(statePath) else seedPath
        with open(source) as file:
            data = json.load(file)
        self.sizes = data["sizes"]
        self.count = sum((a + 1) * b for a, b in zip(self.sizes, self.sizes[1:]))
        self.weights = decode(data["weights"], self.count)
        self.round = data.get("round", 0)
        self.updates = data.get("updates", 0)

    def getModel(self):
        with self.lock:
            return {"sizes": self.sizes, "round": self.round,
                    "updates": self.updates, "weights": encode(self.weights)}

    def submit(self, update):
        if not isinstance(update, dict) or type(update.get("round")) is not int:
            raise ValueError("invalid update")
        delta = decode(update.get("delta"), self.count)
        norm = math.sqrt(sum(v * v for v in delta))
        if norm > self.MAX_NORM:
            delta = [v * self.MAX_NORM / norm for v in delta]
        with self.lock:
            age = self.round - update["round"]
            if age < 0 or age > self.MAX_STALENESS:
                raise ValueError("stale round")
            # Older updates count for less, as in FedBuff (Nguyen et al. 2022).
            self.buffer.append([v / math.sqrt(1 + age) for v in delta])
            self.updates += 1
            if len(self.buffer) >= self.updatesPerRound:
                self.aggregate()
            return {"round": self.round, "updates": self.updates, "pending": len(self.buffer)}

    def aggregate(self):
        step = trimmedMean(self.buffer, self.TRIM)
        self.weights = [w + self.learningRate * s for w, s in zip(self.weights, step)]
        self.buffer = []
        self.round += 1
        if self.statePath:
            self.save()

    def save(self):
        # A read-only host still learns, but only until it restarts.
        try:
            os.makedirs(os.path.dirname(self.statePath) or ".", exist_ok=True)
            temporary = self.statePath + ".tmp"
            with open(temporary, "w") as file:
                json.dump({"sizes": self.sizes, "round": self.round,
                           "updates": self.updates, "weights": encode(self.weights)}, file)
            os.replace(temporary, self.statePath)
        except OSError as error:
            print(f"Could not save the federated model: {error}")
