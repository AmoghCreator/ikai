#!/usr/bin/env bash
# sync-and-review.sh — T091
# Sync all subscribed namespaces, then surface open proposals.
set -euo pipefail

echo "=== IKAI Sync and Review ==="

echo "[1/3] Syncing subscribed namespaces..."
ikai sync --json

echo ""
echo "[2/3] Checking for open proposals..."
PROPOSALS=$(ikai lint --show-proposals --json)
echo "$PROPOSALS"

echo ""
echo "[3/3] Traversing each proposal (BFS depth 1)..."
# Extract proposal IDs and traverse each
echo "$PROPOSALS" | grep -o '"id": "[^"]*"' | cut -d'"' -f4 | while read -r id; do
  if [ -n "$id" ]; then
    echo "--- Traversing proposal $id ---"
    ikai traverse "$id" --algo bfs --depth 1 --json
  fi
done

echo ""
echo "=== Sync and review complete ==="
