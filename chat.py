"""Optional bridge to a small language model running on your own machine.

Set EXODUS_LLM_URL to an OpenAI-compatible server, for example Ollama at
http://127.0.0.1:11434/v1, and EXODUS_LLM_MODEL to a model it has. Without
them Vesper uses her written lines.
"""
import json
import os
import urllib.request

MAX_CHARS = 6000


def isAvailable():
    return bool(os.environ.get("EXODUS_LLM_URL"))


def cleanMessages(data):
    if not isinstance(data, dict) or not isinstance(data.get("system"), str):
        raise ValueError("invalid request")
    messages = data.get("messages")
    if not isinstance(messages, list) or not 1 <= len(messages) <= 12:
        raise ValueError("invalid messages")
    cleaned = [{"role": "system", "content": data["system"]}]
    for message in messages:
        if (not isinstance(message, dict) or message.get("role") not in ("user", "assistant")
                or not isinstance(message.get("content"), str)):
            raise ValueError("invalid message")
        cleaned.append({"role": message["role"], "content": message["content"]})
    if sum(len(m["content"]) for m in cleaned) > MAX_CHARS:
        raise ValueError("too long")
    return cleaned


def generate(messages):
    body = {"model": os.environ.get("EXODUS_LLM_MODEL", "qwen2.5:1.5b"),
            "messages": messages, "max_tokens": 140, "temperature": 0.7, "stream": False}
    headers = {"Content-Type": "application/json"}
    key = os.environ.get("EXODUS_LLM_KEY")
    if key:
        headers["Authorization"] = "Bearer " + key
    request = urllib.request.Request(os.environ["EXODUS_LLM_URL"].rstrip("/") + "/chat/completions",
                                     data=json.dumps(body).encode(), headers=headers)
    with urllib.request.urlopen(request, timeout=18) as response:
        return json.load(response)["choices"][0]["message"]["content"]
