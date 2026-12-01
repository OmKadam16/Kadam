# D-56 contract backend: Python, standard library only.
import json
import os
import sys
from http.cookies import SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT, SITE = int(sys.argv[1]), sys.argv[2]
TYPES = {".html": "text/html", ".css": "text/css", ".js": "text/javascript"}
last_order = None


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def jar(self):
        cookie = SimpleCookie(self.headers.get("Cookie", ""))
        return {key: morsel.value for key, morsel in cookie.items()}

    def json(self, status, value):
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        global last_order
        path = self.path.split("?")[0]
        jar = self.jar()
        if path == "/session":
            self.send_response(204)
            self.send_header("Set-Cookie", "sid=s3cr3t; Path=/; HttpOnly")
            self.send_header("Set-Cookie", "csrftoken=tok123; Path=/")
            self.end_headers()
            return
        if path == "/api/orders":
            if jar.get("sid") != "s3cr3t":
                return self.json(401, {"error": "signed out"})
            if self.headers.get("X-CSRFToken") != "tok123":
                return self.json(403, {"error": "csrf"})
            length = int(self.headers.get("Content-Length", "0"))
            last_order = json.loads(self.rfile.read(length))
            return self.json(201, {"ok": True})
        self.json(404, {})

    def do_GET(self):
        path = self.path.split("?")[0]
        jar = self.jar()
        if path == "/api/products":
            if jar.get("sid") != "s3cr3t":
                return self.json(401, {"error": "signed out"})
            return self.json(200, [{"name": "Apples"}, {"name": "Pears"}])
        if path == "/api/last-order":
            return self.json(404, {}) if last_order is None else self.json(200, last_order)
        file = os.path.join(SITE, path.lstrip("/"))
        if os.path.isdir(file):
            file = os.path.join(file, "index.html")
        if not os.path.isfile(file):
            self.send_response(404)
            self.end_headers()
            return
        with open(file, "rb") as handle:
            body = handle.read()
        self.send_response(200)
        self.send_header("Content-Type", TYPES.get(os.path.splitext(file)[1], "application/octet-stream"))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)


server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
print("ready", flush=True)
server.serve_forever()
