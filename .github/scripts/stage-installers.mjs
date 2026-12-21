// Use a single upload root. A wildcard in the release directory preserves

// the version subdirectory when Actions downloads the artifact into kit/.
import {copyFileSync, mkdirSync, readFileSync, statSync} from 'node:fs';
import {join} from 'node:path';

const version = JSON.parse(readFileSync('package.json', 'utf8')).version;
const source = join('releases', 'v' + version + '-preview');
const targets = new Map([
  ['windows', ['Lexora-Studio-Windows.zip', ...['x64', 'arm64'].flatMap(cpu => [
    'Lexora-Setup-' + version + '-' + cpu + '.exe',
    'Lexora-Portable-' + version + '-' + cpu + '.zip'
  ])]],
  ['mac', ['Lexora-Studio-macOS-universal.pkg', 'Lexora-Studio-macOS-universal.dmg']],
  ['amd64', ['lexora_' + version + '_amd64.deb']],
  ['arm64', ['lexora_' + version + '_arm64.deb']]
]);
const names = targets.get(process.argv[2]);
if (!names) throw Error('Expected windows, mac, amd64 or arm64');
mkdirSync('installer-upload');
for (const name of names) {
  const file = join(source, name);
  const info = statSync(file);
  if (!info.isFile() || !info.size) throw Error('Invalid installer: ' + file);
  copyFileSync(file, join('installer-upload', name));
  console.log('Staged ' + name);
}
