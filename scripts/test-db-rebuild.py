"""Rebuild and test migrations in a disposable DB, never resetting development data."""
from pathlib import Path
import subprocess
import uuid
import re

root = Path(__file__).resolve().parents[1]
container = 'supabase_db_vivaio'
database = 'vivaio_test_' + uuid.uuid4().hex
notifications = '20261130152313_application_notifications.sql'
# Confirmed, accepted, unverified rejected, and unconfirmed rows that predate notifications.
history = """insert into public.member_applications(id,full_name,email,phone,linkedin,location,referral,
  achievement,work_examples,proposal,availability,status,email_verified_at,reviewed_at)
select ('30000000-0000-4000-8000-00000000000'||n)::uuid,'Historical','history'||n||'@example.com','+390000',
  'https://linkedin.com/in/example','padova',array['event'],'Example','Example','Example','Example',s,v,now()-interval '1 day'
from (values (1,'submitted',now()),(2,'accepted',now()),(3,'rejected',null),(4,'submitted',null)) h(n,s,v);"""
backfilled = """select count(*)=4 and bool_and(case right(id::text,1)
  when '1' then staff_notified_at is not null and outcome_notified_at is null
  when '2' then staff_notified_at is not null and outcome_notified_at is not null
  when '3' then staff_notified_at is null and outcome_notified_at is not null
  else staff_notified_at is null and outcome_notified_at is null end)
  and not exists(select 1 from public.pending_application_notifications(100))
from public.member_applications where id::text like '30000000-%';"""

def docker(*args, sql=None):
    result = subprocess.run(['docker', 'exec', '-i', container, *args], input=sql,
                            text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stdout + result.stderr)
    return result.stdout

def psql(sql):
    return docker('psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database, sql=sql)

created = False
try:
    docker('createdb', '-U', 'postgres', '--template=template0', database)
    created = True
    # Match the platform's extension schema; roles are cluster-wide.
    docker('psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database,
           sql='create schema extensions; grant usage on schema extensions to public;')
    for migration in sorted((root / 'supabase/migrations').glob('*.sql')):
        if migration.name == notifications:
            psql(history)
        docker('psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database,
               sql=migration.read_text())
    if psql(backfilled).strip() != 't':
        raise RuntimeError('Notification backfill would email historical applications')
    psql("delete from public.member_applications where id::text like '30000000-%';")
    print('notification backfill: clean rebuild passed')
    for test in sorted((root / 'supabase/tests/database').glob('*.sql')):
        output = docker('psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres',
                        '-d', database, sql=test.read_text())
        if re.search(r'^(not ok|Bail out!)', output, re.M) or not re.search(r'^1\.\.[1-9][0-9]*$', output, re.M):
            raise RuntimeError(output)
        print(f'{test.name}: clean rebuild passed')
finally:
    if created:
        docker('dropdb', '-U', 'postgres', '--if-exists', database)
