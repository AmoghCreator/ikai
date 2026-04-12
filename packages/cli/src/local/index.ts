// local/ module — filesystem operations for .ikai/ and nodes/
export {
  readNodeFile,
  writeNodeFile,
  listNodeFiles,
  readAllNodeFiles,
  computeContentHash,
  titleToSlug,
  resolveNodeFilename,
  nodeRelativePath,
} from './node-file.js';

export {
  readGraphIndex,
  writeGraphIndex,
  emptyIndex,
  rebuildGraphIndex,
  upsertNodeEntry,
  removeNodeEntry,
  addEdgeEntry,
  removeEdgeEntry,
  deterministicEdgeId,
  findNodeInIndex,
} from './graph-index.js';

export {
  readNamespaceConfig,
  writeNamespaceConfig,
  findNamespaceRoot,
  isNamespaceDir,
} from './namespace-config.js';

export {
  readNamespaceRegistry,
  writeNamespaceRegistry,
  registerNamespace,
  unregisterNamespace,
  listNamespaces,
  findNamespace,
} from './namespace-registry.js';

export {
  readRemotesConfig,
  writeRemotesConfig,
  addRemote,
  removeRemote,
  listRemotes,
  getRemote,
  getDefaultRemote,
  setDefaultRemote,
} from './remote-config.js';

export {
  copySourceToStore,
  hashFile,
  listSources,
  sourceExistsByHash,
} from './source-store.js';
