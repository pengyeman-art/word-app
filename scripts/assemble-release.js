#!/usr/bin/env node
"use strict";

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const androidDir = path.join(__dirname, "..", "android");
const isWin = process.platform === "win32";
const gradlewPath = path.join(androidDir, isWin ? "gradlew.bat" : "gradlew");

if (!fs.existsSync(gradlewPath)) {
  console.error("Gradle wrapper not found at " + gradlewPath);
  process.exit(1);
}

// Absolute path so cwd is not searched (NoDefaultCurrentDirectoryInExePath).
// On Windows, .bat files require a shell; Unix can exec the wrapper directly.
const result = spawnSync(gradlewPath, ["assembleRelease"], {
  cwd: androidDir,
  stdio: "inherit",
  shell: isWin
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status == null ? 1 : result.status);
