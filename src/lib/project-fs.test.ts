import { describe, expect, it } from 'vitest';
import {
  isManagedSiteOutput,
  listFileTreePaths,
  pruneFileTree,
  readProjectFolder,
  writeFileTree,
  writeProjectFolder,
  type FsDirectoryHandle,
  type FsFileHandle,
} from './project-fs';

class FakeFile implements FsFileHandle {
  kind = 'file' as const;
  content = new Uint8Array();
  constructor(public name: string) {}
  async getFile(): Promise<File> {
    return new File([this.content as BlobPart], this.name);
  }
  async createWritable() {
    const file = this;
    let buffer: Uint8Array[] = [];
    return {
      async write(data: BufferSource | string) {
        if (typeof data === 'string') buffer.push(new TextEncoder().encode(data));
        else buffer.push(new Uint8Array(data as ArrayBuffer));
      },
      async close() {
        const total = buffer.reduce((n, b) => n + b.length, 0);
        const joined = new Uint8Array(total);
        let offset = 0;
        for (const part of buffer) {
          joined.set(part, offset);
          offset += part.length;
        }
        file.content = joined;
        buffer = [];
      },
    };
  }
}

class FakeDir implements FsDirectoryHandle {
  kind = 'directory' as const;
  children = new Map<string, FakeFile | FakeDir>();
  constructor(public name: string) {}
  async *entries(): AsyncIterableIterator<[string, FsFileHandle | FsDirectoryHandle]> {
    for (const [name, child] of this.children) yield [name, child] as [string, FsFileHandle | FsDirectoryHandle];
  }
  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle> {
    const existing = this.children.get(name);
    if (existing instanceof FakeDir) return existing;
    if (options?.create) {
      const created = new FakeDir(name);
      this.children.set(name, created);
      return created;
    }
    throw new Error(`NotFound: ${name}`);
  }
  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle> {
    const existing = this.children.get(name);
    if (existing instanceof FakeFile) return existing;
    if (options?.create) {
      const created = new FakeFile(name);
      this.children.set(name, created);
      return created;
    }
    throw new Error(`NotFound: ${name}`);
  }
  async removeEntry(name: string, options?: { recursive?: boolean }): Promise<void> {
    const child = this.children.get(name);
    // Faithful to FSA: removing a non-empty directory without recursive throws.
    if (child instanceof FakeDir && child.children.size > 0 && !options?.recursive) {
      throw new Error(`InvalidModificationError: directory not empty: ${name}`);
    }
    this.children.delete(name);
  }
  async queryPermission(): Promise<PermissionState> {
    return 'granted';
  }
  async requestPermission(): Promise<PermissionState> {
    return 'granted';
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

describe('project folder adapter (fake FSA)', () => {
  it('writes the managed tree and deletes only stale managed files', async () => {
    const root = new FakeDir('mysite');
    const pages = new FakeDir('pages');
    const stalePage = new FakeFile('old.json');
    stalePage.content = enc.encode('stale');
    pages.children.set('old.json', stalePage);
    const keepPage = new FakeFile('index.json');
    keepPage.content = enc.encode('old-home');
    pages.children.set('index.json', keepPage);
    const assetsDir = new FakeDir('assets');
    const staleAsset = new FakeFile('stale.png');
    staleAsset.content = enc.encode('x');
    assetsDir.children.set('stale.png', staleAsset);
    const userFile = new FakeFile('notes.txt');
    userFile.content = enc.encode('mine');
    root.children.set('pages', pages);
    root.children.set('assets', assetsDir);
    root.children.set('notes.txt', userFile);

    await writeProjectFolder(root, {
      'project.json': '{"version":1}',
      'pages/index.json': '{"version":1,"id":"home"}',
      'assets/logo.png': new Uint8Array([1, 2, 3]),
    });

    const back = await readProjectFolder(root);
    expect(dec.decode(back['project.json'])).toBe('{"version":1}');
    expect(dec.decode(back['pages/index.json'])).toContain('"id":"home"');
    expect(back['assets/logo.png']).toEqual(new Uint8Array([1, 2, 3]));
    expect(back['pages/old.json']).toBeUndefined();
    expect(back['assets/stale.png']).toBeUndefined();
    // Unrelated user files survive untouched.
    expect(userFile.content).toEqual(enc.encode('mine'));
  });

  it('round-trips nested-slug pages and prunes stale nested pages (review blocker 1)', async () => {
    const root = new FakeDir('site');
    await writeProjectFolder(root, {
      'project.json': '{"version":1}',
      'pages/index.json': '{}',
      'pages/blog/post.json': '{"slug":"blog/post"}',
    } satisfies Record<string, string>);
    const back = await readProjectFolder(root);
    expect(dec.decode(back['pages/blog/post.json'])).toContain('blog/post');

    // Remove the nested page: stale cleanup must find it recursively.
    await writeProjectFolder(root, {
      'project.json': '{"version":1}',
      'pages/index.json': '{}',
    } satisfies Record<string, string>);
    const after = await readProjectFolder(root);
    expect(after['pages/blog/post.json']).toBeUndefined();
    expect(dec.decode(after['pages/index.json'])).toBe('{}');
  });

  it('writes a site tree and prunes only stale managed outputs (dist-site)', async () => {
    const dist = new FakeDir('dist-site');
    const stale = (dir: FakeDir, name: string, text: string) => {
      const file = new FakeFile(name);
      file.content = enc.encode(text);
      dir.children.set(name, file);
      return file;
    };
    stale(dist, 'index.html', 'old home');
    stale(dist, 'styles.css', 'old css');
    stale(dist, 'notes.txt', 'mine');
    const oldPage = new FakeDir('oldpage');
    stale(oldPage, 'index.html', 'stale page');
    dist.children.set('oldpage', oldPage);
    const assetsDir = new FakeDir('assets');
    stale(assetsDir, 'stale.png', 'x');
    dist.children.set('assets', assetsDir);

    const files: Record<string, string | Uint8Array> = {
      'index.html': 'new home',
      'styles.css': 'new css',
      'assets/logo.png': new Uint8Array([1, 2, 3]),
    };
    await writeFileTree(dist, files);
    const removed = await pruneFileTree(dist, new Set(Object.keys(files)), isManagedSiteOutput);

    expect(removed.sort()).toEqual(['assets/stale.png', 'oldpage/index.html']);
    expect((await listFileTreePaths(dist)).sort()).toEqual([
      'assets/logo.png',
      'index.html',
      'notes.txt',
      'styles.css',
    ]);
    // The user's own file in the export folder survives; stale page dir is gone.
    expect(dist.children.has('notes.txt')).toBe(true);
    expect(dist.children.has('oldpage')).toBe(false);
  });

  it('classifies managed site outputs', () => {
    expect(isManagedSiteOutput('index.html')).toBe(true);
    expect(isManagedSiteOutput('blog/post/index.html')).toBe(true);
    expect(isManagedSiteOutput('styles.css')).toBe(true);
    expect(isManagedSiteOutput('runtime.js')).toBe(true);
    expect(isManagedSiteOutput('robots.txt')).toBe(true);
    expect(isManagedSiteOutput('sitemap.xml')).toBe(true);
    expect(isManagedSiteOutput('assets/hero.jpg')).toBe(true);
    expect(isManagedSiteOutput('notes.txt')).toBe(false);
    expect(isManagedSiteOutput('keep.bin')).toBe(false);
  });
});
