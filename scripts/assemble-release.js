#!/usr/bin/env node
"use strict";

const { spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");

const androidDir = path.join(__dirname, "..", "android");
const wrapperJar = path.join(
  androidDir,
  "gradle",
  "wrapper",
  "gradle-wrapper.jar"
);

if (!fs.existsSync(wrapperJar)) {
  console.error("Gradle wrapper JAR not found at " + wrapperJar);
  process.exit(1);
}

function resolveJava() {
  let home = process.env.JAVA_HOME;
  if (home) {
    // Windows installers often set JAVA_HOME with surrounding quotes.
    home = home.trim().replace(/^"(.*)"$/, "$1").replace(/^'(.*)'$/, "$1");
    const candidate = path.join(
      home,
      "bin",
      process.platform === "win32" ? "java.exe" : "java"
    );
    if (fs.existsSync(candidate)) return candidate;
  }
  return "java";
}

const javaBin = resolveJava();

// Run the wrapper JAR directly — no .bat/cmd quoting, works with spaces in paths.
const result = spawnSync(
  javaBin,
  ["-jar", wrapperJar, "assembleRelease"],
  {
    cwd: androidDir,
    stdio: "inherit",
    shell: false,
    env: process.env
  }
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status == null ? 1 : result.status);
