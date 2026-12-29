#!/usr/bin/env python3
"""Ask Gemini to watch a public YouTube video and write down its steps."""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

PROMPT = """Watch this tutorial, both picture and sound. Write in Markdown:
goal, prerequisites, ordered steps, exact commands, prompts and settings shown,
and the expected result. Give every line an MM:SS timestamp. Copy on-screen text
exactly. Mark anything you cannot read as unreadable; do not guess."""


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("url")
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--model", default=os.environ.get("GEMINI_MODEL", "gemini-flash-latest"))
    a = p.parse_args()
    if not re.match(r"https://((www|m)\.)?(youtube\.com|youtu\.be)/", a.url):
        sys.exit("Gemini can only open public YouTube links")
    key = os.environ.get("GEMINI_API_KEY")
    if not key:
        sys.exit("GEMINI_API_KEY is not set")

    body = {"contents": [{"parts": [{"file_data": {"file_uri": a.url}},
                                    {"text": PROMPT}]}]}
    request = urllib.request.Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{a.model}:generateContent",
        json.dumps(body).encode(),
        {"Content-Type": "application/json", "x-goog-api-key": key})
    try:
        with urllib.request.urlopen(request, timeout=600) as response:
            data = json.load(response)
    except urllib.error.HTTPError as e:
        sys.exit(f"Gemini answered {e.code}: {e.read().decode(errors='replace')[:800]}")
    except OSError as e:
        sys.exit(f"Could not reach Gemini: {e}")

    answer = (data.get("candidates") or [{}])[0]
    text = "".join(part.get("text", "") for part in
                   answer.get("content", {}).get("parts", []) if not part.get("thought"))
    if not text:
        sys.exit(f"Gemini returned no text: {json.dumps(data)[:800]}")
    if answer.get("finishReason") != "STOP":
        text += f"\n\n> Incomplete: Gemini stopped with {answer.get('finishReason')}\n"
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(text + "\n", encoding="utf-8")
    print(f"Wrote {a.out}")


if __name__ == "__main__":
    main()
