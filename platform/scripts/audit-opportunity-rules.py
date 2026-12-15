"""Audit the private research rules without exporting their contents to a public repo.

Usage: python scripts/audit-opportunity-rules.py <package.zip>
This is a structural audit, not approval of an agency's eligibility criteria.
"""
import collections
import json
import sys
import zipfile
from urllib.parse import urlparse


def main(path):
    with zipfile.ZipFile(path) as package:
        rules = json.loads(package.read('01_assistance/eligibility_rules.json'))
        programmes = json.loads(package.read('01_assistance/government_programmes.json'))
    ids = {p['programme_id'] for p in programmes}
    seen = set()
    problems = []
    fields = {'citizenship', 'age_min', 'age_max', 'paid_up_capital_min', 'sector', 'business_size'}
    operators = {'eq', 'in', 'gte', 'lte', 'note'}
    mapped = 0
    unmatched = []
    for rule in rules:
        key = rule.get('rule_id')
        if not key or key in seen:
            problems.append(f'duplicate or missing rule ID: {key}')
        seen.add(key)
        if rule.get('programme_id') not in ids:
            problems.append(f'{key}: missing programme')
        url = urlparse(rule.get('evidence_url') or '')
        if url.scheme != 'https' or not url.hostname:
            problems.append(f'{key}: invalid evidence URL')
        if rule.get('approved_for_import') is not False:
            problems.append(f'{key}: unexpected import approval')
        field = rule.get('inok_candidate_field')
        if field is not None:
            if field not in fields:
                problems.append(f'{key}: unsupported candidate field')
            elif rule.get('operator') not in operators:
                problems.append(f'{key}: unsupported matcher operator')
            else:
                mapped += 1
        else:
            unmatched.append(rule)
    # These are overlapping review dimensions, not a false claim that every rule
    # fits one exclusive technical bucket. Human assessment and missing inputs
    # can both apply to the same agency condition.
    document_words = ('document', 'evidence', 'certificate', 'licence', 'license', 'permit', 'invoice', 'statement')
    dimensions = {
        'missing_business_profile_field_or_adapter': sum(r.get('handling') == 'New input or adapter' for r in unmatched),
        'unsupported_operator': sum(r.get('operator') not in operators for r in unmatched),
        'conditional_eligibility': sum(r.get('rule_type') == 'conditional' for r in unmatched),
        'documentary_requirement': sum(any(w in r.get('profile_field', '').lower() for w in document_words) for r in unmatched),
        'discretionary_assessment': sum(r.get('rule_type') == 'discretion' for r in unmatched),
        'non_machine_evaluable_or_preference': sum(r.get('handling') in ('Reviewer assessment', 'Preference only') for r in unmatched),
        'insufficient_official_evidence': sum(r.get('verification_status') == 'Unresolved' for r in unmatched),
    }
    print(json.dumps({
        'programmes': len(programmes), 'rules': len(rules),
        'source_status': dict(collections.Counter(r.get('verification_status') for r in rules)),
        'handling': dict(collections.Counter(r.get('handling') for r in rules)),
        'type': dict(collections.Counter(r.get('rule_type') for r in rules)),
        'candidate_field_and_operator_compatible': mapped,
        'not_directly_mappable': len(unmatched),
        'unmatched_review_dimensions_overlap': dimensions,
        'approved_for_live_matching': 0,
        'structural_problems': problems,
    }, indent=2))
    if problems or len(rules) != 750 or len(programmes) != 136:
        raise SystemExit(1)


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit('Usage: audit-opportunity-rules.py <package.zip>')
    main(sys.argv[1])
