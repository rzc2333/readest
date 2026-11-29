import { stripDuplicateMarker } from '@/utils/path';

type SevenZipFS = {
  writeFile(path: string, data: Uint8Array): void;
  mkdir(path: string): void;
  readdir(path: string): string[];
  stat(path: string): { mode: number; size: number };
  isDir(mode: number): boolean;
  isFile(mode: number): boolean;
  chmod(path: string, mode: number): void;
  readFile(path: string): Uint8Array;
  unlink(path: string): void;
  rmdir(path: string): void;
};

type SevenZipModule = {
  FS: SevenZipFS;
  callMain(args: string[]): number;
};

type SevenZipFactory = (
  options: { noInitialRun: boolean; locateFile: (path: string) => string },
) => Promise<SevenZipModule>;

declare global {
  interface Window {
    SevenZip?: SevenZipFactory;
  }
}

export interface ArchiveEntry {
  filename: string;
  directory?: boolean;
  uncompressedSize?: number;
}

export interface ArchiveLoader {
  entries: ArchiveEntry[];
  loadBlob: (filename: string) => Promise<Blob>;
  getSize: (filename: string) => number;
  getComment: () => Promise<string | null>;
}

const ARCHIVE_EXTS = ['cbr', 'cbt', 'cb7'];

const IMAGE_MIMES: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
};

/** CBR/CBT/CB7 are comic books in RAR, TAR and 7z archives. */
export const isComicArchive = (file: File): boolean => {
  const name = stripDuplicateMarker(file.name || '').toLowerCase();
  return ARCHIVE_EXTS.some((ext) => name.endsWith(`.${ext}`));
};

/**
 * Detection by content, not just name: the library stores every comic under
 * the generic .cbz name, so a re-opened CBR/CBT/CB7 must still be recognized.
 */
export const isComicArchiveFile = async (file: File): Promise<boolean> => {
  if (isComicArchive(file)) return true;
  const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
  if (head.length < 6) return false;
  // RAR4 / RAR5
  if (
    head[0] === 0x52 &&
    head[1] === 0x61 &&
    head[2] === 0x72 &&
    head[3] === 0x21 &&
    head[4] === 0x1a &&
    head[5] === 0x07
  ) {
    return true;
  }
  // 7z
  if (
    head[0] === 0x37 &&
    head[1] === 0x7a &&
    head[2] === 0xbc &&
    head[3] === 0xaf &&
    head[4] === 0x27 &&
    head[5] === 0x1c
  ) {
    return true;
  }
  // USTAR / GNU tar: "ustar" at offset 257
  if (head.length > 262 && String.fromCharCode(...head.slice(257, 262)) === 'ustar') {
    return true;
  }
  return false;
};

let sevenZipPromise: Promise<SevenZipModule> | undefined;

const loadSevenZip = (): Promise<SevenZipModule> => {
  if (sevenZipPromise) return sevenZipPromise;
  sevenZipPromise = new Promise<SevenZipModule>((resolve, reject) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      reject(new Error('Comic archive decoding requires a browser environment'));
      return;
    }
    if (window.SevenZip) {
      window.SevenZip({ noInitialRun: true, locateFile: (path) => `/7z/${path}` }).then(
        resolve,
        reject,
      );
      return;
    }
    const script = document.createElement('script');
    script.src = '/7z/7zz.umd.js';
    script.onload = () => {
      if (!window.SevenZip) {
        reject(new Error('Failed to load the 7-Zip decoder'));
        return;
      }
      window.SevenZip({ noInitialRun: true, locateFile: (path) => `/7z/${path}` }).then(
        resolve,
        reject,
      );
    };
    script.onerror = () => reject(new Error('Failed to load the 7-Zip decoder'));
    document.head.appendChild(script);
  });
  return sevenZipPromise;
};

const collectEntries = (fs: SevenZipFS, dir: string, prefix: string, out: ArchiveEntry[]) => {
  for (const name of fs.readdir(dir)) {
    if (name === '.' || name === '..') continue;
    const path = `${dir}/${name}`;
    const stat = fs.stat(path);
    if (fs.isDir(stat.mode)) {
      collectEntries(fs, path, `${prefix}${name}/`, out);
    } else if (fs.isFile(stat.mode)) {
      out.push({ filename: `${prefix}${name}`, uncompressedSize: stat.size });
    }
  }
};

/**
 * Extract a comic archive into the decoder's in-memory filesystem and expose
 * the same loader shape as a CBZ, so foliate-js can page through it unchanged.
 */
export const openComicArchive = async (file: File): Promise<ArchiveLoader> => {
  const mod = await loadSevenZip();
  const { FS } = mod;
  const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const input = `/comic-${id}`;
  const outDir = `/comic-out-${id}`;
  const paths = new Map<string, string>();

  try {
    FS.writeFile(input, new Uint8Array(await file.arrayBuffer()));
    FS.mkdir(outDir);
    mod.callMain(['x', '-y', `-o${outDir}`, input]);

    const entries: ArchiveEntry[] = [];
    collectEntries(FS, outDir, '', entries);
    for (const entry of entries) {
      paths.set(entry.filename, `${outDir}/${entry.filename}`);
    }

    return {
      entries,
      loadBlob: async (filename) => {
        const path = paths.get(filename);
        if (!path) throw new Error(`Archive entry not found: ${filename}`);
        // 7-Zip writes extracted files without read permission; MEMFS enforces
        // modes, so make the entry readable before reading it back.
        FS.chmod(path, 0o644);
        const bytes = FS.readFile(path);
        const dot = filename.toLowerCase().lastIndexOf('.');
        const type =
          dot >= 0
            ? (IMAGE_MIMES[filename.slice(dot)] ?? 'application/octet-stream')
            : 'application/octet-stream';
        return new Blob([new Uint8Array(bytes)], { type });
      },
      getSize: (filename) => entries.find((e) => e.filename === filename)?.uncompressedSize ?? 0,
      getComment: async () => null,
    };
  } catch (e) {
    try {
      FS.unlink(input);
      FS.rmdir(outDir);
    } catch {
      // best-effort cleanup
    }
    throw e;
  }
};
