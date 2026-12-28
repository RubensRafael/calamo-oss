/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: "node",
  rootDir: ".",
  testRegex: "\\.spec\\.ts$",
  moduleFileExtensions: ["ts", "js"],
  transform: {
    "^.+\\.ts$": [
      "ts-jest",
      { isolatedModules: true, diagnostics: { ignoreCodes: [151002] } },
    ],
  },
};
