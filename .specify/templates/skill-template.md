---
# YAML frontmatter — REQUIRED for every skill
#
# RULES:
#   - `name` must be the URL-safe slug matching the directory name (e.g., graph-traversal)
#   - `description` MUST be quoted (single or double) whenever it contains a colon `:`,
#     otherwise YAML will silently fail to parse. Use the "REQUIRED for X. Use when Y.
#     Triggers: Z. Excludes N." pattern — Copilot matches this text to decide when to
#     load the skill.
#
name: "[slug]"
description: "REQUIRED for [domain area]. Use when [specific scenario]. Triggers: [keyword1], [keyword2], [keyword3]. Excludes [out-of-scope areas]."
---

# [Domain Name] Skill

<!--
  Replace [Domain Name] with the human-readable skill name (e.g., "Graph Traversal").
  This heading should match the `name` field in the frontmatter (title-cased).
-->

## When This Skill Applies

<!--
  PURPOSE: Explicit trigger conditions and exclusions. This section is the primary
  matching surface for agents deciding whether to load the skill. Be specific.

  Structure:
    - "USE FOR:" — concrete triggers (commands, file patterns, keywords, scenarios)
    - "DO NOT USE FOR:" — clear exclusions to prevent false positives
-->

**USE FOR:**
- [Specific trigger 1 — e.g., "Implementing or debugging BFS, DFS, or k-hop traversal"]
- [Specific trigger 2 — e.g., "Authoring or modifying files in packages/cli/src/graph/"]
- [Specific trigger 3 — e.g., "Working with the `ikai traverse` command"]

**DO NOT USE FOR:**
- [Exclusion 1 — e.g., "Graph store mutations (add/update/remove nodes or edges)"]
- [Exclusion 2 — e.g., "Ingest or lint operations unrelated to traversal"]

## Core Knowledge

<!--
  PURPOSE: Domain-specific instructions, patterns, architectural decisions, and
  worked examples. This is the main body of the skill — write it as authoritative
  guidance the agent should follow when the skill is loaded.

  Structure recommendations:
    ### [Subsection 1 — e.g., Architecture / Key Concepts]
    ### [Subsection 2 — e.g., Patterns & Best Practices]
    ### [Subsection 3 — e.g., Worked Examples]
    ### [Subsection 4 — e.g., Common Pitfalls]
-->

### [Key Concepts]

[Describe the core domain model, architectural principles, or data structures the agent
needs to understand before doing any work in this area.]

### [Patterns & Best Practices]

[List the patterns that MUST be followed. Use bullet points with explicit DO / DO NOT
framing where ambiguity is common.]

- [Pattern 1 — e.g., "Always pass `direction` explicitly; default 'both' can be surprising"]
- [Pattern 2]
- [Pattern 3]

### Worked Examples

<!--
  At least one worked example is required. Examples should show:
    - The command or code the agent should produce
    - The expected outcome
    - Why this pattern is correct (not just what)
-->

**Example 1 — [Brief Title]**

```[language or text]
[example content — CLI invocation, TypeScript snippet, config block, etc.]
```

_Why this works_: [Brief explanation of the key decision made in this example.]

**Example 2 — [Brief Title]** *(optional)*

```[language or text]
[example content]
```

## Edge Cases

<!--
  PURPOSE: Boundary conditions and ambiguous scenarios that the agent might
  mishandle without explicit guidance. At least 3 entries required.
-->

- **[Edge Case 1 title]**: [Description of the boundary condition and how to handle it correctly]
- **[Edge Case 2 title]**: [Description]
- **[Edge Case 3 title]**: [Description]

## Common Pitfalls

<!--
  OPTIONAL but strongly recommended. List failure modes that are easy to fall into
  when working in this domain — especially silent failures where the wrong answer
  looks plausible.
-->

- **[Pitfall 1]**: [What goes wrong and how to avoid it]
- **[Pitfall 2]**: [What goes wrong and how to avoid it]
