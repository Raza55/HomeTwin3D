// Writes 3dash-addon/CHANGELOG.md, which Home Assistant shows when it offers an update:
// the newest versions of the root CHANGELOG.md. Run it after every change there:
//
//   npm run changelog:addon
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const VERSIONS = 10;
const REPOSITORY = 'https://github.com/Raza55/HomeTwin3D/blob/main/';

export function addonChangelog(source) {
  const versions = source.replace(/\r\n/g, '\n').split(/^(?=## \d)/m).slice(1, VERSIONS + 1).map(section => section.trim()
    // The update dialog finds the new versions by headings with nothing but the number.
    .replace(/^## (\S+)(?: · (.+?))?(?: (\(\d\d\.\d\d\.\d{4}\)))?$/m, (_, version, title, date) =>
      `## ${version}\n\n${[title && `**${title}**`, date].filter(Boolean).join(' ')}`)
    // Links of the root file do not work from there.
    .replace(/\]\((?![a-z]+:|#)/g, `](${REPOSITORY}`));
  return `<!-- Generated from ../CHANGELOG.md by tools/addon-changelog.mjs. Do not edit. -->
# Änderungsverlauf

Die letzten ${versions.length} Versionen, alle weiteren stehen im [vollständigen Verlauf](${REPOSITORY}CHANGELOG.md).

${versions.join('\n\n')}\n`;
}

const here = path => fileURLToPath(new URL(path, import.meta.url));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  writeFileSync(here('../3dash-addon/CHANGELOG.md'), addonChangelog(readFileSync(here('../CHANGELOG.md'), 'utf8')));
  console.log('3dash-addon/CHANGELOG.md written.');
}
