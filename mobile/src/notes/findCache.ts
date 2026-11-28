// 찾기(Ctrl+F)용: 글자 층이 없는 쪽(그림으로 된 PDF)을 글자 인식으로 읽은 글을 이 기기에 저장해 둔다.
// 글자 인식은 쪽마다 1초쯤 걸려서 365쪽이면 몇 분 → 한 번 읽은 쪽은 다음부터 바로 찾는다.
// 노트 폴더 안(notebooks/<id>/findText.json)에 두어 노트를 지우면 같이 지워진다. 동기화·내보내기에는 안 들어간다.
// PDF를 바꾸면(크기가 달라지면), 또는 읽는 방법을 바꾸면(VERSION) 버리고 다시 읽는다.
import type { Fs } from "./store.ts";

/** 글자 인식 방법을 바꾸면(그림 크기 등) 올린다 → 예전에 읽은 글은 버리고 다시 읽는다 */
export const FIND_CACHE_VERSION = 2;

type Saved = { v?: number; size: number | null; pages: Record<string, string> };

export type FindCache = {
  /** PDF 쪽 번호(0부터)의 저장된 글. 없으면 undefined */
  get(pdfIndex: number): string | undefined;
  set(pdfIndex: number, text: string): void;
  /** 새로 읽은 쪽이 있으면 파일에 쓴다 */
  flush(): Promise<void>;
};

const pathOf = (nbId: string) => `notebooks/${nbId}/findText.json`;

export async function openFindCache(fs: Fs, nbId: string): Promise<FindCache> {
  const size = fs.fileSize ? await fs.fileSize(`notebooks/${nbId}/source.pdf`).catch(() => null) : null;
  let pages: Record<string, string> = {};
  try {
    const t = await fs.readText(pathOf(nbId));
    const s = t ? (JSON.parse(t) as Saved) : null;
    if (s && s.pages && typeof s.pages === "object" && s.size === size && s.v === FIND_CACHE_VERSION) pages = s.pages;
  } catch {
    pages = {}; // 깨진 파일이면 처음부터 다시 읽는다
  }
  let dirty = false;
  return {
    get: (i) => (typeof pages[i] === "string" ? pages[i] : undefined),
    set(i, text) {
      pages[i] = text;
      dirty = true;
    },
    async flush() {
      if (!dirty) return;
      dirty = false;
      try {
        await fs.writeText(pathOf(nbId), JSON.stringify({ v: FIND_CACHE_VERSION, size, pages } satisfies Saved));
      } catch {
        // 저장 못 해도 찾기는 된다 (다음에 다시 읽을 뿐)
      }
    },
  };
}
