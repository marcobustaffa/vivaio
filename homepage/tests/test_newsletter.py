"""Newsletter API contract and backend-boundary tests; no external connections."""
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from serve import create_server
from newsletter_api import NewsletterBackend, NewsletterUnavailable, normalize_email


class BackendTests(unittest.TestCase):
    def test_email_normalization_and_validation(self):
        self.assertEqual(normalize_email(' Reader+events@Example.com '), 'reader+events@example.com')
        for value in [None, 123, '', 'not-an-email', 'two@@example.com', 'a b@example.com', 'x'*255+'@example.com']:
            with self.subTest(value=value), self.assertRaises(ValueError):
                normalize_email(value)

    def test_rpc_uses_backend_credentials_and_fixed_source(self):
        response = Mock()
        response.read.return_value = b'"00000000-0000-4000-8000-000000000001"'
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        with patch('newsletter_api.urlopen', return_value=response) as request:
            NewsletterBackend('http://127.0.0.1:54321', 'server-only-key').subscribe('reader@example.com')
        sent = request.call_args.args[0]
        self.assertEqual(sent.full_url, 'http://127.0.0.1:54321/rest/v1/rpc/request_newsletter_subscription')
        self.assertEqual(json.loads(sent.data), {'p_email':'reader@example.com','p_source':'newsletter_form'})
        self.assertEqual(sent.get_header('Apikey'), 'server-only-key')

    def test_upstream_failure_and_missing_configuration(self):
        for error in [URLError('offline'), TimeoutError(), HTTPError('http://local', 500, 'error', {}, None)]:
            with self.subTest(error=error), patch('newsletter_api.urlopen', side_effect=error), self.assertRaises(NewsletterUnavailable):
                NewsletterBackend('http://local', 'key').subscribe('reader@example.com')
        with self.assertRaises(NewsletterUnavailable):
            NewsletterBackend().subscribe('reader@example.com')

    def test_incomplete_explicit_configuration_never_falls_back(self):
        with patch.dict('os.environ', {'SUPABASE_URL':'https://example.supabase.co'}, clear=True), patch('newsletter_api.subprocess.run') as cli:
            self.assertFalse(NewsletterBackend.configure().available)
            cli.assert_not_called()

    def test_invalid_success_payload_is_not_reported_as_saved(self):
        response = Mock()
        response.__enter__ = Mock(return_value=response)
        response.__exit__ = Mock(return_value=False)
        for payload in [b'null', b'{}', b'"not-a-uuid"', b'not-json']:
            response.read.return_value = payload
            with self.subTest(payload=payload), patch('newsletter_api.urlopen',return_value=response), self.assertRaises(NewsletterUnavailable):
                NewsletterBackend('http://local','key').subscribe('reader@example.com')


class EndpointTests(unittest.TestCase):
    def setUp(self):
        log_patch = patch('serve.PreviewHandler.log_message')
        log_patch.start()
        self.addCleanup(log_patch.stop)
        self.backend = Mock()
        self.server = create_server(port=0, backend=self.backend)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.url = f'http://127.0.0.1:{self.server.server_port}/api/newsletter'

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join()

    def post(self, payload, **headers):
        request = Request(self.url, data=payload, headers={'Content-Type':'application/json', **headers}, method='POST')
        try:
            response = urlopen(request)
        except HTTPError as response_error:
            response = response_error
        with response:
            return response.status, dict(response.headers), json.loads(response.read())

    def test_success_only_after_backend_saves(self):
        code, headers, result = self.post(b'{"email":" Reader@Example.com "}')
        self.assertEqual(code,200)
        self.assertEqual(result,{'ok':True})
        self.backend.subscribe.assert_called_once_with('reader@example.com')
        self.assertIn('no-store',headers['Cache-Control'])

    def test_invalid_requests_do_not_touch_database(self):
        for data in [b'{', b'[]', b'{"email":"bad"}', b'{"email":null}', b'{"email":"ok@example.com","status":"subscribed"}']:
            with self.subTest(data=data):
                self.assertEqual(self.post(data)[0],400)
        self.backend.subscribe.assert_not_called()

    def test_origin_media_type_and_size_restrictions(self):
        self.assertEqual(self.post(b'{"email":"a@example.com"}',Origin='https://other.example')[0],403)
        self.assertEqual(self.post(b'{}',**{'Content-Type':'text/plain'})[0],415)
        self.assertEqual(self.post(b'x'*2049)[0],413)
        self.backend.subscribe.assert_not_called()

    def test_failure_is_generic_without_false_success(self):
        self.backend.subscribe.side_effect = NewsletterUnavailable('private backend details')
        code, _, data = self.post(b'{"email":"reader@example.com"}')
        self.assertEqual(code,503)
        self.assertNotIn('ok',data)
        self.assertNotIn('private',json.dumps(data))

    def test_rate_limit_is_bounded_and_returns_retry_after(self):
        for _ in range(20):
            self.assertEqual(self.post(b'{"email":"reader@example.com"}')[0],200)
        code, headers, _ = self.post(b'{"email":"reader@example.com"}')
        self.assertEqual(code,429)
        self.assertEqual(headers['Retry-After'],'60')
        self.assertEqual(self.backend.subscribe.call_count,20)


if __name__ == '__main__':
    unittest.main()
