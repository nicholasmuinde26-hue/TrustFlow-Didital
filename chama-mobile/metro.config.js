// Metro needs to see files outside the app root (the shared module
// catalog lives at ChamaManager/shared/). watchFolders adds that tree.
const { getDefaultConfig } = require('expo/metro-config');
const path = require('path');

const projectRoot = __dirname;
const config = getDefaultConfig(projectRoot);

config.watchFolders = [path.resolve(projectRoot, '../shared')];

module.exports = config;
