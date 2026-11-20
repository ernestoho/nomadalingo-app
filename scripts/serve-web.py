#!/usr/bin/env python3
"""Static file server with SPA fallback, for screenshotting the exported web build.

`expo export --platform web` with output "single" emits one index.html that
resolves routes on the client, so a deep link like /e/<slug> must be answered
with index.html rather than a 404.
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = sys.argv[1]
PORT = int(sys.argv[2])


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_GET(self):
        path = self.path.split("?")[0].split("#")[0]
        target = os.path.join(ROOT, path.lstrip("/"))
        if path != "/" and not os.path.exists(target):
            self.path = "/index.html"
        return super().do_GET()

    def log_message(self, *args):
        pass


ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
