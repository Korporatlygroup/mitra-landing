"""Prepare a private, record-level management review index from the supplied ZIP.

This is a queue, not an approval or publication operation. Usage:
python scripts/prepare-opportunity-approval.py package.zip programme-url-evidence.json action-verification.json output.json [spotchecks.json]
"""
import collections
import datetime as dt
import json
import sys
import zipfile


def main(package_path, programmes_path, actions_path, output_path, spotchecks_path=None):
    today = dt.date.today().isoformat()
    with zipfile.ZipFile(package_path) as package:
        read = lambda name: json.loads(package.read(name))
        groups = {
            'programme': read('01_assistance/government_programmes.json'),
            'event': read('02_opportunities/events.json'),
            'tender': read('02_opportunities/tenders.json'),
            'resource': read('02_opportunities/resources.json'),
            'announcement': read('01_assistance/government_announcements.json'),
            'watchlist': read('02_opportunities/watchlist.json'),
        }
        source_map = {s['source_id']: s for s in read('02_opportunities/sources.json')}
        action_rows = read('02_opportunities/actions.json')
    programme_evidence = {x['id']: x for x in json.load(open(programmes_path, encoding='utf8'))}
    if spotchecks_path:
        for check in json.load(open(spotchecks_path, encoding='utf8')):
            programme_evidence[check['id']] = check
    action_evidence = {x['action_id']: x for x in json.load(open(actions_path, encoding='utf8'))}
    actions_by_record = collections.defaultdict(list)
    for action in action_rows:
        actions_by_record[action['record_id']].append(action)
    output = []
    for kind, records in groups.items():
        for index, record in enumerate(records):
            rid = record.get('programme_id') or record.get('announcement_id') or record.get('record_id') or (f'watch-{index + 1:03d}' if kind == 'watchlist' else None)
            if not rid:
                raise ValueError(f'missing ID in {kind}')
            title = record.get('official_name') or record.get('title') or rid
            urls = [source_map[s]['url'] for s in record.get('source_ids', []) if s in source_map]
            if kind == 'programme':
                urls = [record.get('official_programme_url')]
                gate = record.get('matching_gate')
                status = record.get('availability_status')
                check = programme_evidence.get(rid, {})
                if gate == 'review_before_matching' and check.get('status') == 'page_name_match' and not (record.get('closes_on') and record['closes_on'] < today):
                    state, reason = 'candidate_for_admin_evidence_review', 'Research says active; official URL and programme identity screened. Dates, benefits and rules still need authorised review.'
                elif gate == 'review_before_matching':
                    state, reason = 'source_exception', 'Active research lead needs an accessible identity-matched official source or current-date check.'
                elif status in ('Closed', 'Expired', 'Suspended', 'Active but temporarily closed'):
                    state, reason = 'unavailable', status
                else:
                    state, reason = 'held', f'{gate}: {status}'
            elif kind == 'event':
                if record.get('calendar_state') == 'hold' or record.get('end_date', '') < today:
                    state, reason = 'held', 'Held event or past end date'
                else:
                    state, reason = 'candidate_for_admin_evidence_review', 'Research calendar and official source require reviewer confirmation of dates, venue and registration route.'
            elif kind == 'tender':
                if (record.get('closes_at') or '')[:10] < today or (record.get('briefing_required_at') or '')[:10] < today and bool(record.get('briefing_required_at')):
                    state, reason = 'held', 'Close or mandatory briefing has passed'
                else:
                    state, reason = 'candidate_for_admin_evidence_review', 'Notice and procurement route require reviewer confirmation.'
            elif kind == 'resource':
                checks = [action_evidence.get(a['action_id'], {}) for a in actions_by_record[rid]]
                if any(c.get('result') != 'reachable_unconfirmed' for c in checks):
                    state, reason = 'source_exception', 'An associated action is blocked, missing or placeholder content.'
                else:
                    state, reason = 'candidate_for_admin_evidence_review', 'Official resource and action context require reviewer confirmation.'
            elif kind == 'announcement':
                urls = [record.get('official_url')]
                state, reason = 'candidate_for_admin_evidence_review', 'Research announcement needs source-content and date confirmation before publication.'
            else:
                state, reason = 'held', 'Watchlist is internal only.'
            output.append({'kind': kind, 'id': rid, 'title': title, 'queue_state': state,
                           'reason': reason, 'official_urls': [u for u in urls if u],
                           'action_ids': [a['action_id'] for a in actions_by_record[rid]],
                           'reviewed_by_management': False, 'published': False})
    with open(output_path, 'w', encoding='utf8') as out:
        json.dump({'prepared_on': today, 'records': output}, out, indent=2, ensure_ascii=False)
    counts = collections.Counter((r['kind'], r['queue_state']) for r in output)
    print(json.dumps({f'{kind}:{state}': n for (kind, state), n in sorted(counts.items())}, indent=2))


if __name__ == '__main__':
    if len(sys.argv) not in (5, 6):
        raise SystemExit('Usage: prepare-opportunity-approval.py package.zip programme-evidence.json action-evidence.json output.json [spotchecks.json]')
    main(*sys.argv[1:])
