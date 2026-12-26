#!/usr/bin/env python3
"""Serves the releases to the simulator and switches its appearance for the tests.

XCUIDevice.appearance leaves the simulator in light mode for good, so the tests ask the host instead:
GET /appearance/dark or /appearance/light.
"""
import functools
import http.server
import subprocess
import sys

RELEASES, UDID = sys.argv[1:]


class Handler(http.server.SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path not in ("/appearance/dark", "/appearance/light"):
            return super().do_GET()
        theme = self.path.rsplit("/", 1)[1]
        result = subprocess.run(["xcrun", "simctl", "ui", UDID, "appearance", theme])
        self.send_response(200 if result.returncode == 0 else 500)
        self.end_headers()


http.server.ThreadingHTTPServer(("127.0.0.1", 8790), functools.partial(Handler, directory=RELEASES)).serve_forever()
