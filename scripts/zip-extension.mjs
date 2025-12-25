#!/usr/bin/env node

import { createWriteStream, existsSync, readFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import archiver from "archiver";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Read package.json for version
const packageJson = JSON.parse(
  readFileSync(resolve(__dirname, "../package.json"), "utf-8")
);

const distPath = resolve(__dirname, "../dist");
const outputPath = resolve(__dirname, "../dist");
const zipFileName = `day30en-plugin-v${packageJson.version}.zip`;
const zipFilePath = resolve(outputPath, zipFileName);

// Check if dist folder exists
if (!existsSync(distPath)) {
  console.error('❌ dist folder not found. Please run "pnpm build" first.');
  process.exit(1);
}

// Create a file to stream archive data to
const output = createWriteStream(zipFilePath);
const archive = archiver("zip", {
  zlib: { level: 9 } // Sets the compression level
});

// Listen for all archive data to be written
output.on("close", function () {
  console.log("✅ Extension packaged successfully!");
  console.log(`📦 File: ${zipFileName}`);
  console.log(`📊 Size: ${(archive.pointer() / 1024).toFixed(2)} KB`);
  console.log(`📍 Location: ${zipFilePath}`);
});

// Good practice to catch warnings
archive.on("warning", function (err) {
  if (err.code === "ENOENT") {
    console.warn("⚠️ Warning:", err);
  } else {
    throw err;
  }
});

// Good practice to catch errors
archive.on("error", function (err) {
  throw err;
});

// Pipe archive data to the file
archive.pipe(output);

// Add dist folder contents to the archive (excluding the zip file itself)
archive.glob("**/*", {
  cwd: distPath,
  ignore: ["*.zip"]
});

// Finalize the archive
archive.finalize();
