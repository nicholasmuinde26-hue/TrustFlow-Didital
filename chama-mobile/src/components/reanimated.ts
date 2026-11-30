// Configure Reanimated logger safely to avoid console noise
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { configureReanimatedLogger } = require('react-native-reanimated');
  if (typeof configureReanimatedLogger === 'function') {
    configureReanimatedLogger({
      strict: false,
    });
  }
} catch {
  // safe fallback
}

export {};
