const alias = { '^@/(.*)$': '<rootDir>/src/$1' };

module.exports = {
  projects: [
    // La app, con React Native simulado. `npm test`.
    {
      displayName: 'app',
      preset: 'jest-expo',
      moduleNameMapper: alias,
      setupFilesAfterEnv: ['<rootDir>/src/test/asyncStorage.ts', '<rootDir>/src/test/nativeCalendar.ts'],
      testPathIgnorePatterns: ['/node_modules/', '/android/', '/ios/', '<rootDir>/supabase/'],
    },
    // Las operaciones de la función `api`, en Node contra la base local. `npm run test:api`.
    {
      displayName: 'api',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/supabase/functions/**/*.test.ts'],
      moduleNameMapper: alias,
      transform: { '\\.ts$': ['babel-jest', { presets: ['babel-preset-expo'] }] },
    },
  ],
};
