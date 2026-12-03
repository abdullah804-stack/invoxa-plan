// The app lives in an npm workspace, so Metro watches the repo root and
// resolves packages from both the app and the root node_modules.
const path = require('node:path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const workspaceRoot = path.resolve(projectRoot, '../..');
const sharedSource = path.resolve(workspaceRoot, 'packages/shared/src');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [workspaceRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(workspaceRoot, 'node_modules'),
];
config.resolver.disableHierarchicalLookup = false;

// @invoxa/shared is bundled from its TypeScript source, not from the built
// dist/ folder (dist is gitignored, so a fresh clone or EAS checkout has none).
// The source is ESM that imports itself with .js specifiers, so point those at
// the .ts files Metro actually compiles.
config.resolver.resolveRequest = (context, moduleName, platform) => {
  if (moduleName === '@invoxa/shared') {
    return context.resolveRequest(context, path.join(sharedSource, 'index.ts'), platform);
  }

  if (
    moduleName.startsWith('.') &&
    moduleName.endsWith('.js') &&
    context.originModulePath.startsWith(sharedSource + path.sep)
  ) {
    return context.resolveRequest(context, `${moduleName.slice(0, -3)}.ts`, platform);
  }

  return context.resolveRequest(context, moduleName, platform);
};

module.exports = config;
