#!/usr/bin/env python3
"""Serves the releases to the simulator and does what the tests cannot do from inside it.

GET /appearance/dark or /appearance/light: XCUIDevice.appearance leaves the simulator in light mode for good.
GET /launch?argument=...&argument=... and /terminate: the simulator can stop keeping an app's scenes once
the test runner has started and ended it.
"""
import functools
import http.server
import subprocess
import sys
from urllib.parse import parse_qs, urlsplit

APP = "com.example.mnwui.MNWUIDemo"
RELEASES, UDID = sys.argv[1:]


def command(address):
    """The simctl arguments an address stands for, or None for a file."""
    path, query = urlsplit(address).path, parse_qs(urlsplit(address).query)
    if path in ("/appearance/dark", "/appearance/light"):
        return ["ui", UDID, "appearance", path.rsplit("/", 1)[1]]
    if path == "/launch":
        return ["launch", UDID, APP, *query.get("argument", [])]
    if path == "/terminate":
        return ["terminate", UDID, APP]
    return None


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        arguments = command(self.path)
        if arguments is None:
            return super().do_GET()
        result = subprocess.run(["xcrun", "simctl", *arguments])
        self.send_response(200 if result.returncode == 0 else 500)
        self.end_headers()


http.server.ThreadingHTTPServer(("127.0.0.1", 8790), functools.partial(Handler, directory=RELEASES)).serve_forever()
