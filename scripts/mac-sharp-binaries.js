// macOS release: sharp ships one native binary per CPU as optional packages (@img/sharp-darwin-<arch> and
// @img/sharp-libvips-darwin-<arch>). `npm ci` on an Apple Silicon runner installs the arm64 pair only, so the x64 DMG
// started with "Could not load the "sharp" module using the darwin-x64 runtime" (customer report 2026-12-01).
// This module names the pairs a build needs, installs the missing ones, and checks the packaged apps.
const fs = require('node:fs');
const path = require('node:path');

/** CPU list a `--arch` value builds. */
function archsFor(arch) {
  if (arch === 'arm64' || arch === 'x64') return [arch];
  return ['arm64', 'x64'];
}

/** The sharp binary packages those CPUs need, with the exact versions sharp itself pins. */
function requiredSharpPackages(archs, optionalDependencies) {
  const pinned = optionalDependencies || {};
  const needed = [];
  for (const cpu of archs) {
    for (const name of [`@img/sharp-darwin-${cpu}`, `@img/sharp-libvips-darwin-${cpu}`]) {
      if (!pinned[name]) throw new Error(`sharp does not list ${name}; its packaging changed — update scripts/mac-sharp-binaries.js`);
      needed.push({ name, version: pinned[name] });
    }
  }
  return needed;
}

function isInstalled(root, pkg, exists = fs.existsSync) {
  return exists(path.join(root, 'node_modules', ...pkg.name.split('/'), 'package.json'));
}

function missingSharpPackages(root, packages, exists = fs.existsSync) {
  return packages.filter((pkg) => !isInstalled(root, pkg, exists));
}

/** npm arguments that add the missing pairs without touching package.json or the lockfile. */
function installArgs(missing) {
  // --force: the package's cpu field does not match the build machine, which is the whole point here.
  return ['install', '--no-save', '--force', '--ignore-scripts', ...missing.map((pkg) => `${pkg.name}@${pkg.version}`)];
}

/**
 * Makes sure every CPU of this build has its sharp binary in node_modules. Throws when one is still missing after the
 * install, so a DMG that cannot start is never built.
 */
function ensureSharpBinaries(root, arch, run, exists = fs.existsSync) {
  const sharpPackage = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', 'sharp', 'package.json'), 'utf8'));
  const needed = requiredSharpPackages(archsFor(arch), sharpPackage.optionalDependencies);
  const missing = missingSharpPackages(root, needed, exists);
  if (missing.length) {
    console.log(`sharp binaries missing for this build: ${missing.map((pkg) => pkg.name).join(', ')}`);
    run('npm', installArgs(missing));
  }
  const still = missingSharpPackages(root, needed, exists);
  if (still.length) throw new Error(`sharp binaries still missing: ${still.map((pkg) => pkg.name).join(', ')}`);
  return needed;
}

/** Folder electron-builder writes the unpacked app of one CPU to. */
function appDirFor(outputDir, productName, cpu) {
  return path.join(outputDir, cpu === 'x64' ? 'mac' : `mac-${cpu}`, `${productName}.app`);
}

/** Problems in the packaged apps: a built app whose own CPU's sharp binary is absent. Empty = fine. */
function packagedSharpProblems(outputDir, productName, arch, exists = fs.existsSync) {
  if (arch === 'universal') return [];
  const problems = [];
  for (const cpu of archsFor(arch)) {
    const appDir = appDirFor(outputDir, productName, cpu);
    if (!exists(appDir)) continue;
    const binary = path.join(appDir, 'Contents', 'Resources', 'app.asar.unpacked', 'node_modules', '@img',
      `sharp-darwin-${cpu}`, 'lib', `sharp-darwin-${cpu}.node`);
    if (!exists(binary)) problems.push(`${cpu} app has no sharp binary: ${binary}`);
  }
  return problems;
}

module.exports = { archsFor, requiredSharpPackages, missingSharpPackages, installArgs, ensureSharpBinaries, appDirFor, packagedSharpProblems };
