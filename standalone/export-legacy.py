"""Convert a closed Timeline SQLite snapshot into private, importable JSON files."""
import json
import sqlite3
import sys
from pathlib import Path

source, dest = map(Path, sys.argv[1:])
wal = Path(str(source) + '-wal')
if wal.exists() and wal.stat().st_size:
    raise SystemExit('Checkpoint the source database first.')
db = sqlite3.connect(source.resolve().as_uri() + '?immutable=1&mode=ro', uri=True)
db.row_factory = sqlite3.Row
if db.execute('pragma foreign_key_check').fetchone() or db.execute('pragma integrity_check').fetchone()[0] != 'ok':
    raise SystemExit('Source integrity failure')

def records(table):
    return [dict(row) for row in db.execute('select * from ' + table)]

def date(data):
    return '-'.join(str(data[k]) for k in ('year','month','day') if data.get(k) is not None)

tables = ['timelines', 'events', 'event_attributes', 'event_tags']
original = {t: records(t) for t in tables}
dest.mkdir(mode=0o700, parents=True, exist_ok=False)
restored = {t: [] for t in tables}
for i, timeline in enumerate(original['timelines'], 1):
    doc = dict(name=timeline['name'], legacy=timeline, items=[])
    for event in original['events']:
        if event['timeline_id'] != timeline['id']:
            continue
        attrs = [a for a in original['event_attributes'] if a['event_id']==event['id']]
        tags = [a for a in original['event_tags'] if a['event_id']==event['id']]
        parent = next((a['value'] for a in attrs if a['type']=='parent_event'), '')
        doc['items'].append(dict(id=event['id'], title=event['title'], start=date(event),
            end=date(json.loads(event['end'])) if event['end'] else date(event), parent=parent,
            tags=', '.join(a['tag'] for a in tags), color=json.loads(event['style']).get('fillColor','#158174'),
            notes='\n'.join(filter(None,[event['summary'],event['description']])),
            legacy=event, attributes=attrs, originalTags=tags))
    target = dest / f'timeline-{i}.json'
    target.write_text(json.dumps(doc))
    saved = json.loads(target.read_text())
    restored['timelines'].append(saved['legacy'])
    for item in saved['items']:
        restored['events'].append(item['legacy'])
        restored['event_attributes'].extend(item['attributes'])
        restored['event_tags'].extend(item['originalTags'])
for t in tables:
    if sorted(map(json.dumps, original[t])) != sorted(map(json.dumps, restored[t])):
        raise SystemExit('Mismatch in '+t)
    print(t, len(restored[t]), 'verified')
