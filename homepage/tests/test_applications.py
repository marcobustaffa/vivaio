import hashlib
import json
from pathlib import Path
import sys
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.request import Request, urlopen
from urllib.error import HTTPError
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from application_api import ApplicationBackend, ApplicationInvalid
from newsletter_api import NewsletterUnavailable
from serve import create_server

ID='00000000-0000-4000-8000-000000000001'

class ApplicationBackendTests(unittest.TestCase):
    def test_only_token_hash_is_stored_and_token_goes_to_email(self):
        backend=ApplicationBackend('http://127.0.0.1:54321','server-only-key')
        with patch.object(backend,'rpc',side_effect=[ID,'reader@example.com',None,False]) as rpc, patch.object(backend,'send_confirmation') as mail:
            backend.submit(ID,{'email':' Reader@Example.com '})
        email, token=mail.call_args.args
        self.assertEqual(email,'reader@example.com')
        self.assertEqual(len(token),43)
        self.assertEqual(rpc.call_args_list[1].args[1]['p_token_hash'],hashlib.sha256(token.encode()).hexdigest())
        self.assertNotIn(token,str(rpc.call_args_list))

    def test_resend_cooldown_does_not_send_duplicate_email(self):
        backend=ApplicationBackend('http://localhost:54321','key')
        with patch.object(backend,'rpc',side_effect=[ID,None,False]),patch.object(backend,'send_confirmation') as mail:
            backend.submit(ID,{'email':'reader@example.com'})
        mail.assert_not_called()

    def test_delivery_failure_does_not_claim_success(self):
        backend=ApplicationBackend('http://localhost:54321','key')
        with patch.object(backend,'rpc',side_effect=[ID,'reader@example.com']),patch.object(backend,'send_confirmation',side_effect=NewsletterUnavailable()),self.assertRaises(NewsletterUnavailable):
            backend.submit(ID,{'email':'reader@example.com'})

    def test_confirmation_rejects_invalid_and_expired_or_reused_tokens(self):
        backend=ApplicationBackend('http://localhost:54321','key')
        for token in [None,'', 'wrong', 'a'*100]:
            with self.subTest(token=token),self.assertRaises(ApplicationInvalid): backend.confirm(token)
        with patch.object(backend,'rpc',return_value=False),self.assertRaises(ApplicationInvalid): backend.confirm('a'*43)
        with patch.object(backend,'rpc',return_value=True): backend.confirm('a'*43)

    def test_void_rpc_response_is_valid_for_delivery_timestamp(self):
        response=Mock()
        response.read.return_value=b''
        response.__enter__=Mock(return_value=response)
        response.__exit__=Mock(return_value=False)
        with patch('application_api.urlopen',return_value=response):
            self.assertIsNone(ApplicationBackend('http://localhost','key').rpc('mark_application_email_sent',{}))

    def test_status_requires_a_signed_receipt_or_token(self):
        backend=ApplicationBackend('http://localhost:54321','key')
        with patch.object(backend,'rpc',return_value=True) as rpc:
            self.assertTrue(backend.status({'receipt':backend.receipt(ID)}))
            self.assertTrue(backend.status({'token':'a'*43}))
        for receipt in [ID+'.'+'0'*64,ID+'.'+'é'*64,'invalid']:
            with self.subTest(receipt=receipt),self.assertRaises(ApplicationInvalid):
                backend.status({'receipt':receipt})
        with self.assertRaises(ApplicationInvalid): backend.status({'submission_id':ID})

    def test_no_accidental_local_mail_delivery_for_hosted_backend(self):
        with self.assertRaises(NewsletterUnavailable):
            ApplicationBackend('https://example.supabase.co','key').submit(ID,{'email':'reader@example.com'})

class ApplicationEndpointTests(unittest.TestCase):
    def setUp(self):
        log=patch('serve.PreviewHandler.log_message');log.start();self.addCleanup(log.stop)
        self.backend=Mock()
        self.backend.submit.return_value={'receipt':'signed-receipt','email_confirmed':False}
        self.backend.status.return_value=True
        self.server=create_server(port=0,backend=Mock(),application_backend=self.backend)
        self.thread=threading.Thread(target=self.server.serve_forever,daemon=True);self.thread.start()
    def tearDown(self):
        self.server.shutdown();self.server.server_close();self.thread.join()
    def post(self,path,payload):
        req=Request(f'http://127.0.0.1:{self.server.server_port}'+path,data=json.dumps(payload).encode(),headers={'Content-Type':'application/json'})
        try: response=urlopen(req)
        except HTTPError as error: response=error
        with response: return response.status,json.loads(response.read())
    def test_submit_and_confirm_contracts(self):
        self.assertEqual(self.post('/api/applications',{'submission_id':ID,'application':{'email':'reader@example.com'}}),(200,{'ok':True,'receipt':'signed-receipt','email_confirmed':False}))
        self.backend.submit.assert_called_once_with(ID,{'email':'reader@example.com'})
        self.assertEqual(self.post('/api/applications/confirm',{'token':'a'*43}),(200,{'ok':True}))
        self.backend.confirm.assert_called_once_with('a'*43)
    def test_status_endpoint_returns_only_confirmation_state(self):
        self.assertEqual(self.post('/api/applications/status',{'receipt':'signed-receipt'}),(200,{'ok':True,'email_confirmed':True}))
        self.backend.status.assert_called_once_with({'receipt':'signed-receipt'})

    def test_reject_public_review_actions_and_invalid_contracts(self):
        self.assertEqual(self.post('/api/applications/approve',{})[0],404)
        self.assertEqual(self.post('/api/applications',{'status':'accepted'})[0],400)
        self.assertEqual(self.post('/api/applications/confirm',{'token':'a','status':'accepted'})[0],400)
        self.backend.submit.assert_not_called();self.backend.confirm.assert_not_called()
    def test_error_responses(self):
        self.backend.submit.side_effect=ApplicationInvalid('Please check your answers.')
        self.assertEqual(self.post('/api/applications',{'submission_id':ID,'application':{}})[0],400)
        self.backend.confirm.side_effect=NewsletterUnavailable()
        self.assertEqual(self.post('/api/applications/confirm',{'token':'a'*43})[0],503)
