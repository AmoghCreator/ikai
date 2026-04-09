#!/usr/bin/env bash
# ingest-pipeline.sh — T090
# Usage: ./scripts/bash/ingest-pipeline.sh <source-file> <namespace>
set -euo pipefail

SOURCE_FILE="${1:?Usage: $0 <source-file> <namespace>}"
NAMESPACE="${2:?Usage: $0 <source-file> <namespace>}"

echo "=== IKAI Ingest Pipeline ==="
echo "Source:    $SOURCE_FILE"
echo "Namespace: $NAMESPACE"
echo ""

echo "[1/3] Ingesting source..."
ikai ingest "$SOURCE_FILE" --namespace "$NAMESPACE"

echo ""
echo "[2/3] Linting namespace..."
ikai lint --namespace "$NAMESPACE" --suggest

echo ""
echo "[3/3] Rendering all wiki pages..."
ikai render --all --namespace "$NAMESPACE"

echo ""
echo "=== Pipeline complete ==="
