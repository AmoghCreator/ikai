#!/usr/bin/env bash
# health-check.sh — T092
# Run lint with suggestions and pretty-print the report.
set -euo pipefail

NAMESPACE="${1:-}"

echo "=== IKAI Graph Health Check ==="
echo ""

if [ -n "$NAMESPACE" ]; then
  REPORT=$(ikai lint --namespace "$NAMESPACE" --suggest --json)
else
  REPORT=$(ikai lint --suggest --json)
fi

echo "$REPORT" | python3 -c "
import json, sys
data = json.load(sys.stdin)
issues = data.get('issues', [])
summary = data.get('summary', {})
questions = data.get('suggested_questions', [])

print(f\"Summary: orphans={summary.get('orphans',0)} stale={summary.get('stale',0)} cycles={summary.get('cycles',0)} contradictions={summary.get('contradictions',0)} missing_backlinks={summary.get('missing_backlinks',0)}\")
print('')

if issues:
    print('Issues:')
    for issue in issues:
        t = issue.get('type', 'unknown')
        if t == 'orphan':
            print(f\"  ORPHAN: {issue.get('title')} ({issue.get('node_id','')[:8]}) — {issue.get('suggestion')}\")
        elif t == 'stale':
            print(f\"  STALE: {issue.get('node_id','')[:8]} confidence={issue.get('confidence')} ({issue.get('days_since_update')} days)\")
        elif t == 'cycle':
            print(f\"  CYCLE [{issue.get('severity')}]: {' -> '.join(str(n)[:8] for n in issue.get('nodes', []))}\")
        elif t == 'contradiction':
            print(f\"  CONTRADICTION: edge {issue.get('edge_id','')[:8]}\")
        elif t == 'missing_backlink':
            print(f\"  MISSING BACKLINK: {issue.get('from','')[:8]} -> {issue.get('to','')[:8]} (suggest: {issue.get('suggested_type')})\")
else:
    print('No issues found. Graph is healthy!')

if questions:
    print('')
    print('Suggested Questions:')
    for q in questions:
        print(f'  - {q}')
" 2>/dev/null || echo "$REPORT"

echo ""
echo "=== Health check complete ==="
