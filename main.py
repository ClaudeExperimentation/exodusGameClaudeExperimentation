from flask import Flask, jsonify, redirect, request
from game import Game
from constants import DT, DEFEAT, DRAW
from federated import FederatedServer
import chat
import os

app = Flask(__name__)
app.config["SEND_FILE_MAX_AGE_DEFAULT"] = 0

@app.after_request
def disableCache(response):
    # Static files may be kept, but must be revalidated. API replies may not.
    isStatic = request.path.startswith("/static/")
    response.headers["Cache-Control"] = "no-cache" if isStatic else "no-store"
    return response

game = Game()

ROOT = os.path.dirname(os.path.abspath(__file__))
federation = FederatedServer(
    os.path.join(ROOT, "static", "exodus", "models", "chorus.json"),
    os.environ.get("EXODUS_FED_STATE", os.path.join(ROOT, "instance", "chorus.json"))
)

@app.route("/")
def index():
    # Links to the original game's demo mode still work.
    if request.args.get("demo"):
        return redirect("/classic?demo=1")
    return redirect("/static/exodus/index.html")


# The original term project, still playable as it was.
@app.route("/classic")
def classic():
    return app.send_static_file("main.html")


@app.route("/api/fed/model", methods=["GET"])
def getFederatedModel():
    return jsonify(federation.getModel())


@app.route("/api/fed/update", methods=["POST"])
def submitFederatedUpdate():
    if request.content_length is None or request.content_length > 64 * 1024:
        return jsonify({"error": "Update too large"}), 413

    try:
        return jsonify(federation.submit(request.get_json(silent=True)))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400


@app.route("/api/chat/status", methods=["GET"])
def chatStatus():
    return jsonify({"available": chat.isAvailable()})


@app.route("/api/chat", methods=["POST"])
def chatReply():
    if not chat.isAvailable():
        return jsonify({"error": "No language model configured"}), 503

    try:
        messages = chat.cleanMessages(request.get_json(silent=True))
    except ValueError as error:
        return jsonify({"error": str(error)}), 400

    try:
        return jsonify({"text": chat.generate(messages)})
    except (OSError, ValueError, KeyError, IndexError, TypeError):
        return jsonify({"error": "The language model did not answer"}), 502


@app.route("/api/next-level", methods=["POST"])
def advanceLevel():
    advanced = game.advanceLevel()

    if not advanced:
        return jsonify({"error": "Cannot advance to the next level"}), 409

    return jsonify(game.getState())

@app.route("/api/state", methods=["GET"])
def getGameState():
    return jsonify(game.getState())


@app.route("/api/update", methods=["POST"])
def updateGame():
    playerInput = request.get_json(silent=True)

    if playerInput is None:
        playerInput = {}

    if not isinstance(playerInput, dict):
        return jsonify({"error": "Invalid input"}), 400

    game.update(playerInput, DT)

    return jsonify(game.getState())


@app.route("/api/reset", methods=["POST"])
def resetGame():
    game.reset()
    return jsonify(game.getState())


@app.route("/api/restart", methods=["POST"])
def restartLevel():
    if game.state not in (DEFEAT, DRAW):
        return jsonify({"error": "Cannot restart the level right now"}), 409

    game.restartLevel()

    return jsonify(game.getState())

@app.route("/api/demo-level", methods=["POST"])
def demoLevel():

    if os.environ.get("EXODUS_DEMO") != "1":
        return jsonify({"error": "Demo mode disabled"}), 403

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid request"}), 400

    level = data.get("level")

    if type(level) is not int or level not in (1, 2, 3):
        return jsonify({"error": "Invalid level"}), 400

    game.loadLevel(level)

    return jsonify(game.getState())

if __name__ == "__main__":
    app.run(
        host="127.0.0.1",
        port=5000,
        debug=False
    )