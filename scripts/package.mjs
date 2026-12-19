import { execFileSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync, readdirSync, rmSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
mkdirSync('dist', { recursive: true });
writeFileSync('build/version.js', `window.appVersion = ${JSON.stringify(pkg.version)};\n`);
copyFileSync('vendor/LICENSE.wukong', 'build/LICENSE.wukong');
// The host supplies webxdc.js; never bundle a mock into the .xdc archive.
const archive = resolve('dist', `cchess-xdc-${pkg.version}.xdc`);
rmSync(archive, { force: true });
execFileSync('zip', ['-qr', archive, ...readdirSync('build')], { cwd: 'build' });
console.log(`Packaged ${archive}`);
