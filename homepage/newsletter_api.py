"""Server-only newsletter persistence. Credentials never enter static assets."""

import json
import os
from pathlib import Path
import re
import subprocess
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from uuid import UUID

EMAIL = re.compile(r'^[^\s@]+@[^\s@]+$')


class NewsletterUnavailable(Exception):
    pass


class NewsletterBackend:
    def __init__(self, url=None, key=None):
        self.url = url.rstrip('/') if url else None
        self.key = key

    @classmethod
    def configure(cls):
        url = os.environ.get('SUPABASE_URL')
        key = os.environ.get('SUPABASE_SERVICE_ROLE_KEY')
        if url or key:
            # Never fall back to local credentials when explicit configuration is incomplete.
            parsed = urlparse(url or '')
            secure = parsed.scheme == 'https' or (parsed.scheme == 'http' and parsed.hostname in ('localhost', '127.0.0.1'))
            return cls(url, key) if url and key and parsed.hostname and secure else cls()
        root = Path(__file__).resolve().parent.parent
        try:
            result = subprocess.run(
                [str(root / 'node_modules/.bin/supabase'), 'status', '--output', 'json'],
                cwd=root, capture_output=True, text=True, check=True, timeout=15,
            )
            local = json.loads(result.stdout)
            url = local.get('API_URL', '')
            # Discovery is local-only; never use the existing VITE/hosted configuration.
            if urlparse(url).hostname in ('127.0.0.1', 'localhost'):
                return cls(url, local.get('SERVICE_ROLE_KEY'))
        except (OSError, subprocess.SubprocessError, ValueError):
            pass
        return cls()

    @property
    def available(self):
        return bool(self.url and self.key)

    def subscribe(self, email):
        if not self.available:
            raise NewsletterUnavailable()
        request = Request(
            self.url + '/rest/v1/rpc/request_newsletter_subscription',
            data=json.dumps({'p_email': email, 'p_source': 'newsletter_form'}).encode(),
            headers={'Content-Type': 'application/json', 'apikey': self.key,
                     'Authorization': 'Bearer ' + self.key},
            method='POST',
        )
        try:
            with urlopen(request, timeout=10) as response:
                # The RPC returns a UUID only after the database transaction succeeds.
                UUID(json.loads(response.read(1024)))
        except HTTPError as error:
            error.close()
            raise NewsletterUnavailable() from None
        except (URLError, TimeoutError, OSError, ValueError, TypeError, AttributeError):
            raise NewsletterUnavailable() from None


def normalize_email(value):
    if not isinstance(value, str):
        raise ValueError('Enter a valid email address.')
    email = value.strip().lower()
    if len(email) > 254 or not EMAIL.fullmatch(email):
        raise ValueError('Enter a valid email address.')
    return email
