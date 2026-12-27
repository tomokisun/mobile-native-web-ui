#!/usr/bin/env python3
"""Checks every frame of a transition recording for blank or white content (WVW07).

    python3 frames.py run.mp4 --theme dark --start 3.2 --end 21.0 --junit out.xml --name ios_dark

Only the area between the bars is judged. A frame fails when that area has no text or pictures,
or, in dark mode, when it is bright. Needs ffmpeg and the Python standard library.
"""
import argparse
import base64
import subprocess
import sys
from xml.sax.saxutils import quoteattr

WIDTH, HEIGHT, FPS = 54, 117, 60
TOP, BOTTOM = 0.22, 0.85
BLANK_RANGE = 10  # A blank half measures 0 or 1. Text halfway through a cross-fade still measures about 18.
BRIGHT_SHARE = 0.25  # Share of bright pixels allowed in dark mode.


def judge(frame, theme):
    """Returns why a grayscale WIDTH x HEIGHT frame is bad, or None."""
    area = frame[int(HEIGHT * TOP) * WIDTH:int(HEIGHT * BOTTOM) * WIDTH]
    if theme == "dark" and sum(p > 200 for p in area) / len(area) > BRIGHT_SHARE:
        return "bright"
    # A screen may slide in next to a rendered one, so each half is judged on its own.
    for side, columns in (("left", range(0, WIDTH // 2)), ("right", range(WIDTH // 2, WIDTH))):
        values = [area[y + x] for y in range(0, len(area), WIDTH) for x in columns]
        if max(values) - min(values) < BLANK_RANGE:
            return f"blank {side} half"
    return None


def steady(start, end):
    """Filters for a steady frame rate between two times. Recordings hold only changes, so a seek
    would drop a still screen up to its next change; filling the gaps has to come first."""
    return f"fps={FPS}:start_time=0,trim={start}:{end},setpts=PTS-STARTPTS"


def picture(path, start, end, index):
    """A small JPEG as a data URL, because the log is easier to reach than the recording."""
    command = ["ffmpeg", "-v", "error", "-i", path, "-frames:v", "1",
               "-vf", f"{steady(start, end)},select=eq(n\\,{index}),scale=240:-2", "-q:v", "8", "-f", "mjpeg", "-"]
    return "data:image/jpeg;base64," + base64.b64encode(subprocess.run(command, stdout=subprocess.PIPE).stdout).decode()


def read_frames(path, start, end):
    command = ["ffmpeg", "-v", "error", "-i", path,
               "-vf", f"{steady(start, end)},scale={WIDTH}:{HEIGHT}:flags=area,format=gray", "-f", "rawvideo", "-"]
    process = subprocess.Popen(command, stdout=subprocess.PIPE)
    while len(frame := process.stdout.read(WIDTH * HEIGHT)) == WIDTH * HEIGHT:
        yield frame
    if process.wait() != 0:
        sys.exit("ffmpeg failed")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("video")
    parser.add_argument("--theme", choices=["light", "dark"], required=True)
    parser.add_argument("--start", type=float, default=0)
    parser.add_argument("--end", type=float, required=True)
    parser.add_argument("--junit", required=True)
    parser.add_argument("--name", required=True)
    args = parser.parse_args()

    count, bad, pictures, previous = 0, [], [], None
    for index, frame in enumerate(read_frames(args.video, args.start, args.end)):
        count += 1
        reason = judge(frame, args.theme)
        if reason:
            bad.append(f"{args.start + index / FPS:.2f}s {reason}")
            if reason != previous and len(pictures) < 5:
                pictures.append(f"{bad[-1]} {picture(args.video, args.start, args.end, index)}")
        previous = reason
    # A recording that ends early must not pass by having nothing to judge.
    expected = (args.end - args.start) * FPS
    if count < expected * 0.9:
        bad.append(f"only {count} of {expected:.0f} frames were recorded")

    print(f"{args.name}: {count} frames, {len(bad)} problems", *bad[:20], *pictures, sep="\n  ")
    failure = f"<failure message={quoteattr('; '.join(bad[:20]))}/>" if bad else ""
    with open(args.junit, "w", encoding="utf-8") as out:
        out.write(f"<testsuite><testcase name={quoteattr('WVW07_frames_' + args.name)}>{failure}</testcase></testsuite>\n")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
