"""Offline checks for the planning pack. Run with Python 3."""
import json, re
from datetime import date
from decimal import Decimal
from pathlib import Path
root = Path(__file__).resolve().parent
api = json.loads((root/'contracts/pilot.openapi.json').read_text())
sample = json.loads((root/'fixtures/batch.json').read_text())
schemas = api['components']['schemas']
def check(value, schema):
    if '$ref' in schema:
        return check(value, schemas[schema['$ref'].split('/')[-1]])
    if value is None:
        assert schema.get('nullable')
        return
    if schema['type']=='object':
        assert set(value)==set(schema['required'])
        for k,v in value.items():
            check(v,schema['properties'][k])
    elif schema['type']=='array':
        for item in value:
            check(item,schema['items'])
    elif schema['type']=='boolean':
        assert isinstance(value,bool)
    else:
        assert isinstance(value,str) and value
        if 'pattern' in schema:
            assert re.fullmatch(schema['pattern'],value)
        if schema.get('format')=='date':
            date.fromisoformat(value)
check(sample,schemas['Batch'])
docs_dir = root/'mds' if not (root/'Api.md').is_file() and (root/'mds').is_dir() else root
expected=json.loads((docs_dir/'Api.md').read_text().split('```json')[1].split('```')[0])
check(expected,schemas['Summary'])
for k in ('company','cutoff','batch','date'):
    assert sample[k]==expected['meta'][k]
for k in ('sales','purchases'):
    assert sample[k]==expected[k]
for k,predicate in [('outstanding',lambda b:True),('overdue',lambda b:b['due'] and b['due']<sample['date']),('unknownDue',lambda b:b['due'] is None)]:
    assert sum(Decimal(b['open']) for b in sample['bills'] if predicate(b))==Decimal(expected[k])
for ref in re.findall(r'#/components/schemas/(\w+)',json.dumps(api)):
    assert ref in schemas
for doc in docs_dir.glob('*.md'):
    for link in re.findall(r'\]\(([^)]+)\)',doc.read_text()):
        assert (docs_dir/link).is_file() or (root/link).is_file(),link
assert len(api['paths'])==5
print('Sample shapes, totals, references and local links passed.')
