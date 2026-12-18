#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const www = path.join(root, "www");
const files = ["index.html", "app.js", "style.css"];

fs.mkdirSync(www, { recursive: true });
for (const name of files) {
  fs.copyFileSync(path.join(root, name), path.join(www, name));
}

console.log("Synced web assets to www/");
