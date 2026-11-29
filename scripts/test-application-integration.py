"""Full local application → captured email → confirmation → staff approval check."""
import json
import re
import subprocess
from urllib.request import Request,urlopen
from urllib.error import HTTPError
from urllib.parse import quote
from uuid import uuid4

identifier=str(uuid4())
email='application-integration-'+uuid4().hex+'@example.com'
message_ids=[]

def sql(query, check=True):
    result=subprocess.run(['docker','exec','supabase_db_vivaio','psql','-U','postgres','-d','postgres','-Atc',query],text=True,capture_output=True)
    if check and result.returncode: raise RuntimeError(result.stderr)
    return result

def request(url, payload=None, method=None):
    data=None if payload is None else json.dumps(payload).encode()
    headers={'Content-Type':'application/json'}
    if url.startswith('http://localhost:4173'):
        headers['Origin']='http://localhost:4173'
    req=Request(url,data=data,method=method,headers=headers)
    try: response=urlopen(req,timeout=60)
    except HTTPError as error: response=error
    with response:
        body=response.read()
        try: parsed=json.loads(body) if body else None
        except ValueError: parsed={'error':'Non-JSON response','status':response.status}
        return response.status, parsed

def post(path,payload):
    return request('http://localhost:4173'+path,payload)

application={'full_name':'Integration Applicant','email':email,'phone':'+390000','linkedin':'https://linkedin.com/in/example','location':'padova','referral':['event'],'achievement':'Example','work_examples':'Example','proposal':'Example','availability':'Example','updates':False}
payload={'submission_id':identifier,'application':application}
try:
    result=post('/api/applications',payload)
    assert result[0]==200 and result[1]['ok'] is True and result[1]['email_confirmed'] is False,result
    receipt=result[1]['receipt']
    assert post('/api/applications/status',{'receipt':receipt})==(200,{'ok':True,'email_confirmed':False})
    row=sql(f"select status, email_verified_at is null from public.member_applications where id='{identifier}';").stdout.strip()
    assert row=='submitted|t',row
    denied=sql(f"update public.member_applications set status='accepted' where id='{identifier}';",check=False)
    assert denied.returncode!=0,'approval before verification must fail'
    code,mail=request('http://127.0.0.1:55424/api/v1/search?query='+quote('to:'+email))
    assert code==200 and len(mail['messages'])==1,mail
    message_ids=[m['ID'] for m in mail['messages']]
    _,message=request('http://127.0.0.1:55424/api/v1/message/'+message_ids[0])
    token=re.search(r'/apply/confirm/#token=([A-Za-z0-9_-]{43})',message['Text']).group(1)
    # Loading the confirmation page does not consume the token or verify the email.
    with urlopen('http://localhost:4173/apply/confirm/') as response:
        assert response.status==200
    assert sql(f"select email_verified_at is null from public.member_applications where id='{identifier}';").stdout.strip()=='t'
    # A retry/resend inside the cooldown saves no duplicate app and sends no duplicate email.
    assert post('/api/applications',payload)[0]==200
    _,mail=request('http://127.0.0.1:55424/api/v1/search?query='+quote('to:'+email))
    assert len(mail['messages'])==1
    sql(f"update public.application_email_tokens set created_at=now()-interval '2 days',expires_at=now()-interval '1 day' where application_id='{identifier}';")
    assert post('/api/applications/confirm',{'token':token})[0]==400
    assert post('/api/applications/resend-confirmation',{'token':token})==(200,{'ok':True})
    _,mail=request('http://127.0.0.1:55424/api/v1/search?query='+quote('to:'+email))
    assert len(mail['messages'])==2
    new_id=next(m['ID'] for m in mail['messages'] if m['ID'] not in message_ids)
    message_ids.append(new_id)
    _,message=request('http://127.0.0.1:55424/api/v1/message/'+new_id)
    token=re.search(r'/apply/confirm/#token=([A-Za-z0-9_-]{43})',message['Text']).group(1)
    assert post('/api/applications/confirm',{'token':token})==(200,{'ok':True})
    assert post('/api/applications/confirm',{'token':token})[0]==400
    assert post('/api/applications/status',{'receipt':receipt})==(200,{'ok':True,'email_confirmed':True})
    assert post('/api/applications/status',{'token':token})==(200,{'ok':True,'email_confirmed':True})
    assert post('/api/applications/status',{'receipt':identifier+'.'+'0'*64})[0]==400
    row=sql(f"select status, email_verified_at is not null from public.member_applications where id='{identifier}';").stdout.strip()
    assert row=='submitted|t',row
    sql(f"update public.member_applications set status='accepted' where id='{identifier}';")
    assert sql(f"select status, reviewed_at is not null from public.member_applications where id='{identifier}';").stdout.strip()=='accepted|t'
    assert post('/api/applications',payload)[0]==200
    assert sql(f"select count(*) from public.member_applications where id='{identifier}';").stdout.strip()=='1'
    assert post('/api/applications/confirm',{'token':'invalid'})[0]==400
    print('Passed: real application save, confirmation email, safe page load, single-use verification, retry/resend, and staff approval gate.')
finally:
    sql(f"delete from public.member_applications where id='{identifier}';")
    if not message_ids:
        _,mail=request('http://127.0.0.1:55424/api/v1/search?query='+quote('to:'+email))
        message_ids=[m['ID'] for m in mail.get('messages',[])]
    if message_ids:
        code,_=request('http://127.0.0.1:55424/api/v1/messages',{'IDs':message_ids},'DELETE')
        assert code==200, 'Unable to remove synthetic confirmation messages'
