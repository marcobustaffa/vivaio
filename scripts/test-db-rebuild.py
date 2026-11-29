"""Rebuild and test migrations in a disposable DB, never resetting development data."""
from pathlib import Path
import subprocess
import uuid
import re

root = Path(__file__).resolve().parents[1]
container = 'supabase_db_vivaio'
database = 'vivaio_test_' + uuid.uuid4().hex

def docker(*args, sql=None):
    result = subprocess.run(['docker', 'exec', '-i', container, *args], input=sql,
                            text=True, capture_output=True)
    if result.returncode:
        raise RuntimeError(result.stdout + result.stderr)
    return result.stdout

created = False
try:
    docker('createdb', '-U', 'postgres', '--template=template0', database)
    created = True
    # Match the platform's extension schema; roles are cluster-wide.
    docker('psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database,
           sql='create schema extensions; grant usage on schema extensions to public;')
    for migration in sorted((root / 'supabase/migrations').glob('*.sql')):
        docker('psql', '-X', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', database,
               sql=migration.read_text())
    for test in sorted((root / 'supabase/tests/database').glob('*.sql')):
        output = docker('psql', '-X', '-At', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres',
                        '-d', database, sql=test.read_text())
        if re.search(r'^(not ok|Bail out!)', output, re.M) or not re.search(r'^1\.\.[1-9][0-9]*$', output, re.M):
            raise RuntimeError(output)
        print(f'{test.name}: clean rebuild passed')
finally:
    if created:
        docker('dropdb', '-U', 'postgres', '--if-exists', database)
