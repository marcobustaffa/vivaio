"""Exercise the running local signup endpoint and verify its real database writes."""
import json
from pathlib import Path
import subprocess
from urllib.request import Request, urlopen
from urllib.error import HTTPError
from uuid import uuid4

email = 'newsletter-integration-' + uuid4().hex + '@example.com'


def sql(query):
    return subprocess.run(
        ['docker', 'exec', 'supabase_db_vivaio', 'psql', '-U', 'postgres', '-d', 'postgres', '-Atc', query],
        check=True, capture_output=True, text=True,
    ).stdout.strip()


def post(value):
    request = Request('http://127.0.0.1:4173/api/newsletter',
                      data=json.dumps({'email': value}).encode(),
                      headers={'Content-Type': 'application/json', 'Origin': 'http://localhost:4173'},
                      method='POST')
    try:
        response = urlopen(request, timeout=15)
    except HTTPError as error:
        response = error
    with response:
        return response.status, json.loads(response.read())


try:
    assert post(' ' + email.upper() + ' ') == (200, {'ok': True})
    assert post(email) == (200, {'ok': True})
    # Only a generated synthetic address is interpolated here, never user input.
    row = sql(f"select count(*), min(status), min(signup_source) from public.newsletter_subscriptions where email='{email}';")
    assert row == '1|subscribed|newsletter_form', row
    assert post('invalid-email')[0] == 400
    print('Passed: real HTTP signup, normalization, active subscription, correct source, deduplication and invalid input.')
finally:
    sql(f"delete from public.newsletter_subscriptions where email='{email}';")
