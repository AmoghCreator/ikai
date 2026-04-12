// sync/ module — push/pull/clone logic
export { computeLocalDiff, type DiffEntry, type DiffResult } from './diff-engine.js';
export { pushToRemote, type PushResult } from './push.js';
export { pullFromRemote, type PullResult } from './pull.js';
export { detectConflicts, type ConflictEntry, type ConflictResult } from './conflict.js';
