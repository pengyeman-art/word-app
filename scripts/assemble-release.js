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

let result;
if (isWin) {
  // cmd /S /C strips the outer pair of quotes. Wrap the whole command so a
  // spaced absolute path stays one token: ""C:\path\gradlew.bat" assembleRelease"
  const comspec = process.env.ComSpec || "cmd.exe";
  const cmdline = '""' + gradlewPath + '" assembleRelease"';
  result = spawnSync(comspec, ["/d", "/s", "/c", cmdline], {
    cwd: androidDir,
    stdio: "inherit",
    windowsVerbatimArguments: true
  });
} else {
  result = spawnSync(gradlewPath, ["assembleRelease"], {
    cwd: androidDir,
    stdio: "inherit",
    shell: false
  });
}

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status == null ? 1 : result.status);
