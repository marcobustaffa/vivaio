"""Application storage and local verification mail; no public staff actions."""
import hashlib
import hmac
import json
import os
import re
import secrets
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen
from uuid import UUID

from newsletter_api import NewsletterBackend, NewsletterUnavailable, normalize_email


class ApplicationInvalid(Exception):
    pass


class ApplicationBackend(NewsletterBackend):
    def rpc(self, name, payload):
        if not self.available:
            raise NewsletterUnavailable()
        request = Request(self.url + '/rest/v1/rpc/' + name,
                          data=json.dumps(payload).encode(), method='POST',
                          headers={'Content-Type':'application/json','apikey':self.key,
                                   'Authorization':'Bearer '+self.key})
        try:
            with urlopen(request, timeout=10) as response:
                body=response.read(65536)
                if not body and name == 'mark_application_email_sent':
                    return None
                return json.loads(body)
        except HTTPError as error:
            with error:
                try:
                    code=json.loads(error.read(65536)).get('code')
                except (ValueError, AttributeError):
                    code=None
            if code in ('22023','23502','23514','22P02'):
                raise ApplicationInvalid('Please check the required answers and try again.') from None
            raise NewsletterUnavailable() from None
        except (OSError, URLError, ValueError, TypeError):
            raise NewsletterUnavailable() from None

    def submit(self, submission_id, application):
        try:
            submission_id=str(UUID(submission_id))
        except (ValueError, TypeError, AttributeError):
            raise ApplicationInvalid('Invalid submission identifier.') from None
        if not isinstance(application,dict):
            raise ApplicationInvalid('Invalid application.')
        application=dict(application)
        try:
            application['email']=normalize_email(application.get('email'))
        except ValueError as error:
            raise ApplicationInvalid(str(error)) from None
        # Mailpit is local capture only. Fail closed for nonlocal backend configuration.
        if urlparse(self.url or '').hostname not in ('127.0.0.1','localhost'):
            raise NewsletterUnavailable()
        stored=self.rpc('submit_member_application', {'p_submission_id':submission_id,'p_application':application})
        if stored != submission_id:
            raise NewsletterUnavailable()
        token=secrets.token_urlsafe(32)
        token_hash=hashlib.sha256(token.encode()).hexdigest()
        email=self.rpc('issue_application_email_token', {'p_application_id':submission_id,'p_token_hash':token_hash})
        if email is None:
            return self.submission_status(submission_id)
        if email != application['email']:
            raise NewsletterUnavailable()
        self.send_confirmation(email, token)
        # This metadata supports resend throttling; the token is valid independently.
        self.mark_sent(token_hash)
        return self.submission_status(submission_id)

    def receipt(self, submission_id):
        signature=hmac.new(self.key.encode(), ('vivaio-application-status:v1:'+submission_id).encode(), hashlib.sha256).hexdigest()
        return submission_id+'.'+signature

    def submission_status(self, submission_id):
        return {'receipt':self.receipt(submission_id),
                'email_confirmed': self.rpc('application_confirmation_status', {'p_application_id':submission_id}) is True}

    def status(self, payload):
        if set(payload) == {'receipt'} and isinstance(payload['receipt'],str):
            try:
                identifier, signature=payload['receipt'].split('.')
                identifier=str(UUID(identifier))
            except (ValueError,AttributeError):
                raise ApplicationInvalid('Invalid status receipt.') from None
            if not self.available:
                raise NewsletterUnavailable()
            if not re.fullmatch(r'[0-9a-f]{64}',signature) or not hmac.compare_digest(self.receipt(identifier), payload['receipt']):
                raise ApplicationInvalid('Invalid status receipt.')
            return self.rpc('application_confirmation_status', {'p_application_id':identifier}) is True
        if set(payload) == {'token'} and isinstance(payload['token'],str) and re.fullmatch(r'[A-Za-z0-9_-]{43}',payload['token']):
            return self.rpc('application_confirmation_status', {'p_token_hash':hashlib.sha256(payload['token'].encode()).hexdigest()}) is True
        raise ApplicationInvalid('Invalid confirmation reference.')

    def resend(self, previous_token):
        if not isinstance(previous_token,str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}',previous_token):
            raise ApplicationInvalid('This confirmation link is invalid.')
        if urlparse(self.url or '').hostname not in ('127.0.0.1','localhost'):
            raise NewsletterUnavailable()
        token=secrets.token_urlsafe(32)
        token_hash=hashlib.sha256(token.encode()).hexdigest()
        email=self.rpc('reissue_application_email_token',{
            'p_previous_hash':hashlib.sha256(previous_token.encode()).hexdigest(),
            'p_token_hash':token_hash,
        })
        if email is not None:
            self.send_confirmation(normalize_email(email),token)
            self.mark_sent(token_hash)

    def send_confirmation(self, email, token):
        base=os.environ.get('APPLICATION_BASE_URL','http://localhost:4173').rstrip('/')
        parsed=urlparse(base)
        if parsed.scheme not in ('http','https') or parsed.hostname not in ('localhost','127.0.0.1'):
            raise NewsletterUnavailable()
        link=base+'/apply/confirm/#token='+token
        mail={'From':{'Email':'noreply@vivaio.local','Name':'Vivaio'},
              'To':[{'Email':email}], 'Subject':'Confirm your Vivaio application email',
              'Text':f'Please confirm your email for your Vivaio membership application:\n\n{link}\n\nOpen this link and press Confirm email. The link expires in 24 hours.\n\nEmail confirmation does not approve your membership. Vivaio staff will review your application after confirmation. If you did not apply, ignore this message.'}
        request=Request('http://127.0.0.1:55424/api/v1/send',data=json.dumps(mail).encode(),headers={'Content-Type':'application/json'},method='POST')
        try:
            with urlopen(request,timeout=10) as response:
                response.read(4096)
        except (OSError,URLError,ValueError):
            raise NewsletterUnavailable() from None

    def mark_sent(self, token_hash):
        # Use a service-only RPC to timestamp without exposing token table access.
        self.rpc('mark_application_email_sent', {'p_token_hash':token_hash})

    def confirm(self, token):
        if not isinstance(token,str) or not re.fullmatch(r'[A-Za-z0-9_-]{43}',token):
            raise ApplicationInvalid('This confirmation link is invalid, expired, or already used.')
        if self.rpc('confirm_application_email',{'p_token_hash':hashlib.sha256(token.encode()).hexdigest()}) is not True:
            raise ApplicationInvalid('This confirmation link is invalid, expired, or already used.')
