"""Serve the homepage locally without caching development files."""

from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from collections import deque
from io import BytesIO
import json
import subprocess
from threading import Lock
from time import monotonic
from urllib.parse import urlsplit

from newsletter_api import NewsletterBackend, NewsletterUnavailable, normalize_email
from application_api import ApplicationBackend, ApplicationInvalid

RENDERER = Path(__file__).resolve().parent.parent / 'scripts' / 'site-i18n.mjs'
# Rendered pages: Italian at the route itself, English under /en/.
PAGES = {
    '/': 'index.html',
    '/event/': 'event/index.html',
    '/apply/': 'apply/index.html',
    '/apply/confirm/': 'apply/confirm/index.html',
}


class PreviewHandler(SimpleHTTPRequestHandler):
    def json_response(self, status, payload):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        if status == 429:
            self.send_header('Retry-After', '60')
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        route = urlsplit(self.path).path
        if route not in ('/api/newsletter', '/api/applications', '/api/applications/confirm', '/api/applications/resend-confirmation', '/api/applications/status'):
            return self.json_response(404, {'error': 'Not found.'})
        origin = self.headers.get('Origin')
        port = self.server.server_address[1]
        if (origin and origin not in {f'http://localhost:{port}', f'http://127.0.0.1:{port}'}) or self.headers.get('Sec-Fetch-Site') == 'cross-site':
            return self.json_response(403, {'error': 'Please subscribe from the Vivaio website.'})
        if self.headers.get_content_type() != 'application/json':
            return self.json_response(415, {'error': 'Send a JSON request.'})
        try:
            length = int(self.headers.get('Content-Length', '0'))
        except ValueError:
            length = 0
        limit = 65536 if route == '/api/applications' else 2048
        if length <= 0 or length > limit or self.headers.get('Transfer-Encoding'):
            return self.json_response(413, {'error': 'Invalid request size.'})
        # Bound reads and restrict attempts; this server is for local development.
        self.connection.settimeout(10)
        now = monotonic()
        with self.server.signup_lock:
            attempts = self.server.status_attempts if route == '/api/applications/status' else self.server.signup_attempts
            while attempts and attempts[0] < now - 60:
                attempts.popleft()
            if len(attempts) >= (120 if route == '/api/applications/status' else 20):
                return self.json_response(429, {'error': 'Too many attempts. Please try again in a minute.'})
            attempts.append(now)
        try:
            payload = json.loads(self.rfile.read(length))
            if not isinstance(payload, dict):
                raise ValueError()
            if route == '/api/applications':
                if set(payload) != {'submission_id', 'application'}:
                    raise ValueError()
                details = self.server.application_backend.submit(payload['submission_id'], payload['application'])
                return self.json_response(200, {'ok': True, **details})
            elif route == '/api/applications/status':
                confirmed = self.server.application_backend.status(payload)
                return self.json_response(200, {'ok': True, 'email_confirmed': confirmed})
            elif route == '/api/applications/resend-confirmation':
                if set(payload) != {'token'}:
                    raise ValueError()
                self.server.application_backend.resend(payload['token'])
            elif route == '/api/applications/confirm':
                if set(payload) != {'token'}:
                    raise ValueError()
                self.server.application_backend.confirm(payload['token'])
            else:
                if set(payload) != {'email'}:
                    raise ValueError()
                self.server.newsletter_backend.subscribe(normalize_email(payload['email']))
        except ApplicationInvalid as error:
            return self.json_response(400, {'error': str(error)})
        except (ValueError, UnicodeError, TimeoutError):
            return self.json_response(400, {'error': 'Please check the information and try again.'})
        except NewsletterUnavailable:
            return self.json_response(503, {'error': 'This service is temporarily unavailable. Please try again shortly.'})
        self.json_response(200, {'ok': True})

    def send_head(self):
        # Always return current files, even when an older preview was cached.
        for header in ("If-Modified-Since", "If-None-Match"):
            if header in self.headers:
                del self.headers[header]
        parts = urlsplit(self.path)
        path, lang = parts.path, 'it'
        if path == '/en' or path.startswith('/en/'):
            path, lang = path[3:] or '/', 'en'
        page = PAGES.get(path) or PAGES.get(path.removesuffix('index.html'))
        if page is None and path + '/' in PAGES:
            # Match the static server: page directories end with a slash.
            self.send_response(301)
            self.send_header('Location', ('/en' if lang == 'en' else '') + path + '/')
            self.end_headers()
            return None
        if page is not None:
            # Pages are rendered on every request so edits show up on refresh.
            html = subprocess.run(['node', str(RENDERER), lang, page], check=True, capture_output=True).stdout
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(html)))
            self.end_headers()
            return BytesIO(html)
        if lang == 'en':
            self.path = path + (f'?{parts.query}' if parts.query else '')
        return super().send_head()

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Expires", "0")
        super().end_headers()


def create_server(host="127.0.0.1", port=4173, backend=None, application_backend=None):
    handler = partial(PreviewHandler, directory=str(Path(__file__).resolve().parent))
    server = ThreadingHTTPServer((host, port), handler)
    server.newsletter_backend = backend if backend is not None else NewsletterBackend.configure()
    server.application_backend = application_backend if application_backend is not None else ApplicationBackend(server.newsletter_backend.url, server.newsletter_backend.key)
    server.signup_attempts = deque()
    server.status_attempts = deque()
    server.signup_lock = Lock()
    return server


if __name__ == "__main__":
    with create_server() as server:
        state = "connected" if server.newsletter_backend.available else "unavailable (start Supabase and restart this server)"
        print(f"Newsletter database: {state}", flush=True)
        print("Vivaio preview: http://localhost:4173 (caching disabled)", flush=True)
        server.serve_forever()
