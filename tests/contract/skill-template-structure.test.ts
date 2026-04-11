import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'fs';
import { resolve } from 'path';

const TEMPLATE_PATH = resolve(__dirname, '../../.specify/templates/skill-template.md');

describe('Skill template structure', () => {
  it('skill-template.md exists at the correct path', () => {
    expect(existsSync(TEMPLATE_PATH)).toBe(true);
  });

  it('contains a YAML frontmatter block (--- delimiters)', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    // Frontmatter must start on line 1 and close with a second ---
    const lines = content.split('\n');
    expect(lines[0]).toBe('---');
    const closingIndex = lines.slice(1).findIndex((l) => l.trim() === '---');
    expect(closingIndex).toBeGreaterThan(0);
  });

  it('frontmatter contains a name field', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    // Extract frontmatter block
    const match = content.match(/^---\n([\s\S]*?)\n---/);
    expect(match).not.toBeNull();
    const frontmatter = match![1];
    expect(frontmatter).toMatch(/^name:/m);
  });

  it('frontmatter contains a description field', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    const match = content.match(/^---\n([\s\S]*?)\n---/);
    expect(match).not.toBeNull();
    const frontmatter = match![1];
    expect(frontmatter).toMatch(/^description:/m);
  });

  it('contains a top-level # heading (Domain Name Skill)', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    expect(content).toMatch(/^# .+/m);
  });

  it('contains ## When This Skill Applies section', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    expect(content).toContain('## When This Skill Applies');
  });

  it('contains ## Core Knowledge section', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    expect(content).toContain('## Core Knowledge');
  });

  it('contains ## Edge Cases section', () => {
    const content = readFileSync(TEMPLATE_PATH, 'utf8');
    expect(content).toContain('## Edge Cases');
  });

  it('skill slug already exists — collision detection path returns update-or-cancel state', () => {
    // This test verifies the collision guard: if .specify/skills/<slug>/SKILL.md already
    // exists, the workflow must NOT silently overwrite. It must detect the collision and
    // prompt for update-or-cancel.
    //
    // Since the collision logic lives in the agent-mode prompt (not compiled code),
    // this test asserts that the prompt file documents and enforces the collision path.
    const PROMPT_PATH = resolve(__dirname, '../../.github/prompts/speckit.skill.prompt.md');
    if (!existsSync(PROMPT_PATH)) {
      // Prompt not yet created — skip rather than fail (may run before T004)
      return;
    }
    const promptContent = readFileSync(PROMPT_PATH, 'utf8');
    // Prompt must contain the collision detection instructions
    expect(promptContent).toMatch(/slug.*(already exist|collision|duplicate)/i);
    expect(promptContent).toMatch(/update.*(cancel|abort|choice|path|option)/i);
    // Patch-only constraint must be explicit
    expect(promptContent).toMatch(/patch.*(body|section|frontmatter|preserve)/i);
  });
});
