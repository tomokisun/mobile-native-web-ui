"""Sends the body of every POST to an app on a simulator as a push notification.

UI tests run inside the simulator, where they cannot call simctl themselves.
Usage: push-server.py <simulator udid> <bundle id>
"""
import subprocess
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

udid, bundle = sys.argv[1:]


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        payload = self.rfile.read(int(self.headers["Content-Length"]))
        result = subprocess.run(["xcrun", "simctl", "push", udid, bundle, "-"], input=payload, capture_output=True)
        self.send_response(200 if result.returncode == 0 else 500)
        self.end_headers()
        self.wfile.write(result.stderr)


HTTPServer(("127.0.0.1", 8790), Handler).serve_forever()
