import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { packager } from '@electron/packager';

const work = await mkdtemp(join(tmpdir(), 'resonance-package-'));
const project = JSON.parse(await readFile('package.json', 'utf8'));
const electron = JSON.parse(await readFile('node_modules/electron/package.json', 'utf8'));
try {
  await cp('dist', join(work, 'dist'), { recursive: true });
  await cp('desktop', join(work, 'desktop'), { recursive: true });
  await cp('THIRD_PARTY_NOTICES.md', join(work, 'THIRD_PARTY_NOTICES.md'));
  await writeFile(join(work, 'package.json'), JSON.stringify({
    name: project.name, version: project.version, description: project.description,
    main: project.main, private: true, productName: 'Resonance Studio',
  }));
  await mkdir('release', { recursive: true });
  const result = await packager({
    dir: work, out: resolve('release'), overwrite: true, name: 'Resonance Studio', asar: true,
    executableName: 'resonance-studio', electronVersion: electron.version,
    platform: process.env.RESONANCE_DESKTOP_PLATFORMS || process.platform,
    arch: process.env.RESONANCE_DESKTOP_ARCH || process.arch,
    download: { cacheRoot: join(tmpdir(), 'resonance-electron') },
    electronZipDir: process.env.RESONANCE_ELECTRON_ZIPS,
  });
  for (const artifact of result) console.log(artifact);
} finally {
  await rm(work, { recursive: true, force: true });
}
