import { describe, expect, it } from 'vitest';
import { isComicArchive, isComicArchiveFile } from '@/libs/comicArchive';

describe('comic archive detection', () => {
  it('recognizes the comic archive formats Koodo accepts', () => {
    for (const name of ['book.cbr', 'book.cbt', 'book.cb7', 'BOOK.CBR', 'book.cb7 (1)']) {
      expect(isComicArchive(new File([new Uint8Array([1])], name))).toBe(true);
    }
  });

  it('does not claim plain CBZ or unrelated files', () => {
    for (const name of ['book.cbz', 'book.epub', 'book.pdf', 'book.rar']) {
      expect(isComicArchive(new File([new Uint8Array([1])], name))).toBe(false);
    }
  });
});

describe('comic archive content detection', () => {
  const bytes = (...values: number[]) => new Uint8Array(values);

  it('recognizes archives stored under the generic .cbz name', async () => {
    const rar = new File([bytes(0x52, 0x61, 0x72, 0x21, 0x1a, 0x07, 0x01, 0x00)], 'hash.cbz');
    const sevenZip = new File([bytes(0x37, 0x7a, 0xbc, 0xaf, 0x27, 0x1c)], 'hash.cbz');
    expect(await isComicArchiveFile(rar)).toBe(true);
    expect(await isComicArchiveFile(sevenZip)).toBe(true);
  });

  it('does not mistake an EPUB for a comic archive', async () => {
    const epub = new File([bytes(0x50, 0x4b, 0x03, 0x04)], 'book.epub');
    expect(await isComicArchiveFile(epub)).toBe(false);
  });
});
