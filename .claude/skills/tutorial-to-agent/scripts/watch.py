#!/usr/bin/env python3
"""Extract timestamped frames and a transcript from a video link or file."""
import argparse
import html
import re
import shutil
import subprocess
import sys
from pathlib import Path


def run(cmd):
    result = subprocess.run(cmd, capture_output=True, text=True)
    if result.returncode:
        sys.exit(f"{cmd[0]} failed:\n{result.stderr.strip()[-1500:]}")
    return result.stdout


def stamp(seconds):
    s = int(seconds)
    return f"{s // 3600:02d}:{s // 60 % 60:02d}:{s % 60:02d}"


def seconds(text):
    total = 0.0
    for part in text.replace(",", ".").split(":"):
        total = total * 60 + float(part)
    return total


def transcript(sub_text):
    """VTT or SRT to '[time] text' lines, dropping rolling-caption repeats."""
    out, start, last = [], None, None
    for line in sub_text.splitlines():
        cue = re.match(r"\s*([\d:.,]+)\s+-->", line)
        if cue:
            start = seconds(cue[1])
            continue
        if not line.strip():
            start = None
            continue
        if start is None:
            continue
        text = html.unescape(re.sub(r"<[^>]*>", "", line)).strip()
        if text and text != last:
            out.append(f"[{stamp(start)}] {text}")
            last = text
    return "\n".join(out)


def download(url, out):
    found = sorted(out.glob("source.*"))
    if any(f.suffix == ".mp4" for f in found):
        return
    if not shutil.which("yt-dlp"):
        sys.exit("yt-dlp is needed for links: pip install yt-dlp")
    base = ["yt-dlp", "--no-playlist", "-o", str(out / "source.%(ext)s")]
    run(base + ["-f", "bv*[height<=1080]+ba/b", "--merge-output-format", "mp4",
                "--remux-video", "mp4", "--", url])
    # Captions are optional, so a failure here must not lose the video.
    subs = subprocess.run(
        base + ["--skip-download", "--write-subs", "--write-auto-subs",
                "--sub-langs", "en,en-orig,en-US,en-GB", "--sub-format", "vtt",
                "--", url], capture_output=True, text=True)
    if subs.returncode:
        print("Captions could not be downloaded:", subs.stderr.strip()[-300:])


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("video")
    p.add_argument("--out", required=True, type=Path)
    p.add_argument("--subs", type=Path, help="a .vtt or .srt file to use")
    p.add_argument("--start", default="0", help="seconds or H:MM:SS")
    p.add_argument("--end", help="seconds or H:MM:SS")
    p.add_argument("--every", type=float, help="seconds between frames")
    p.add_argument("--max-frames", type=int, default=80)
    a = p.parse_args()
    if a.max_frames < 1 or (a.every is not None and a.every <= 0):
        p.error("--every and --max-frames must be above zero")
    for tool in ("ffmpeg", "ffprobe"):
        if not shutil.which(tool):
            sys.exit(f"{tool} is needed: install ffmpeg")

    frames = a.out / "frames"
    frames.mkdir(parents=True, exist_ok=True)
    if re.match(r"https?://", a.video):
        download(a.video, a.out)
        video = a.out / "source.mp4"
        subs = a.subs or next(iter(sorted(a.out.glob("source.*.vtt"))), None)
    else:
        video, subs = Path(a.video), a.subs
    if not video.is_file():
        sys.exit(f"No video at {video}")

    length = float(run(["ffprobe", "-v", "error", "-show_entries",
                        "format=duration", "-of", "csv=p=0", str(video)]))
    start = seconds(a.start)
    end = min(seconds(a.end), length) if a.end else length
    if start >= end:
        sys.exit(f"--start must be before the end ({stamp(end)})")
    every = max(a.every or 5, (end - start) / a.max_frames)

    count, t = 0, start
    while t < end and count < a.max_frames:
        name = f"{stamp(t).replace(':', '-')}.{int(t * 1000) % 1000:03d}.jpg"
        run(["ffmpeg", "-v", "error", "-y", "-ss", f"{t:.3f}", "-i", str(video),
             "-frames:v", "1", "-vf", "scale='min(1280,iw)':-2", "-q:v", "3",
             str(frames / name)])
        count += (frames / name).is_file()
        t += every
    print(f"{count} frames, one every {every:.1f}s, in {frames}")

    if subs:
        text = transcript(subs.read_text(encoding="utf-8", errors="replace"))
        (a.out / "transcript.txt").write_text(text + "\n", encoding="utf-8")
        print(f"Transcript: {a.out / 'transcript.txt'}")
    else:
        print("No captions found: this read has frames only. Say so in the spec.")


if __name__ == "__main__":
    main()
