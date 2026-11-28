// PDF 쪽 크기 읽기·쪽 그림 만들기 (기기: 네이티브 모듈)
import { requireOptionalNativeModule } from "expo";

import { repairWithTextLayer } from "../../src/notes/textLayer";

export type PageSize = { w: number; h: number };

/** 글자 하나와 그 상자 (화면에 보이는 쪽 좌표, pt) */
export type PdfChar = [string, number, number, number, number];

type Native = {
  infoAsync(uri: string): Promise<string>;
  textAsync(uri: string, index: number): Promise<string | null>;
  ocrAsync?(uri: string, index: number, widthPx: number): Promise<string>;
  plainTextAsync?(uri: string, index: number): Promise<string | null>; // 안드로이드: 쪽의 글만 (상자 없이)
  renderAsync(uri: string, index: number, widthPx: number, outPath: string): Promise<string>;
  shaAsync?(uri: string): Promise<string>; // 파일의 SHA-256 (조금씩 읽어서, 큰 파일도 메모리를 안 쓴다)
};

const N = requireOptionalNativeModule<Native>("PdfPages");

export const available = !!N;

/** 기기에서 파일 해시를 조금씩 읽어 계산할 수 있는지 (없으면 JS로 통째로 읽어야 해서 큰 파일은 피해야 한다) */
export const canStreamSha = !!N?.shaAsync;

export function fileSha(uri: string): Promise<string> {
  if (!N?.shaAsync) throw new Error("이 앱에서는 파일 해시를 계산할 수 없어요.");
  return N.shaAsync(uri);
}

export async function pdfInfo(uri: string): Promise<PageSize[]> {
  if (!N) throw new Error("이 앱에서는 PDF를 열 수 없어요 (개발용 빌드가 필요해요).");
  return JSON.parse(await N.infoAsync(uri)) as PageSize[];
}

/** index 쪽을 폭 widthPx로 그려 outPath에 저장하고 그 주소(file://)를 돌려준다. */
export async function renderPage(uri: string, index: number, widthPx: number, outPath: string): Promise<string> {
  if (!N) throw new Error("이 앱에서는 PDF를 그릴 수 없어요.");
  return N.renderAsync(uri, index, Math.round(widthPx), outPath);
}

const hasText = (cs: PdfChar[] | null) => !!cs && cs.some((c) => c[0].trim());
const cache = new Map<string, Promise<PdfChar[] | null>>();

/** 쪽의 글자들. PDF 글자 층을 먼저 쓰고, 없으면(스캔본·안드로이드) 글자 인식(OCR)으로 읽는다.
 *  안드로이드는 글자 있는 PDF도 글자 상자를 못 얻어 글자 인식으로 자리를 잡는다 → 글자는 PDF 글자 층 것으로 바로잡는다 (①→0 같은 오독).
 *  둘 다 안 되면 null. 같은 쪽은 한 번만 읽는다 (글자 인식은 쪽마다 1초쯤 걸림). */
/** 쪽의 글만 (자리 없이, 빠르게) — 찾기(Ctrl+F)용. 글자 층이 없으면(스캔본) null */
export async function pagePlainText(uri: string, index: number): Promise<string | null> {
  if (!N) return null;
  try {
    if (N.plainTextAsync) return (await N.plainTextAsync(uri, index)) || null;
    const s = await N.textAsync(uri, index);
    return s ? (JSON.parse(s) as PdfChar[]).map((c) => c[0]).join("") : null;
  } catch {
    return null;
  }
}

/** 글자 인식(OCR)으로 쪽을 읽을 수 있는지 (안드로이드 앱) */
export const canOcr = !!N?.ocrAsync;

/** 글자 층이 없는 쪽(그림으로 된 PDF·스캔본)을 글자 인식으로 읽은 글 — 찾기(Ctrl+F)용. 못 읽으면 null.
 *  쪽마다 1초쯤 걸리므로 부르는 쪽에서 결과를 저장해 둔다 (findCache.ts) */
export async function pageOcrText(uri: string, index: number): Promise<string | null> {
  if (!N?.ocrAsync) return null;
  try {
    // 두 쪽을 펼친 넓은 쪽의 작은 글자(파란 작은 글씨 등)도 읽히게 크게 그린다 (1600px은 작은 영어를 놓쳤다)
    const cs = JSON.parse(await N.ocrAsync(uri, index, 2400)) as PdfChar[];
    return cs.map((c) => c[0]).join("");
  } catch {
    return null;
  }
}

export function pageText(uri: string, index: number): Promise<PdfChar[] | null> {
  if (!N) return Promise.resolve(null);
  const key = `${uri}#${index}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      let cs: PdfChar[] | null = null;
      try {
        const s = await N.textAsync(uri, index);
        cs = s ? (JSON.parse(s) as PdfChar[]) : null;
      } catch {
        cs = null;
      }
      if (hasText(cs) || !N.ocrAsync) return cs;
      try {
        const o = JSON.parse(await N.ocrAsync(uri, index, 2200)) as PdfChar[];
        if (!hasText(o)) return cs;
        let layer = "";
        try {
          layer = (await N.plainTextAsync?.(uri, index)) ?? "";
        } catch {
          layer = "";
        }
        return layer.trim() ? repairWithTextLayer(o, layer) : o;
      } catch {
        return cs;
      }
    })();
    cache.set(key, p);
    if (cache.size > 60) cache.delete(cache.keys().next().value!);
  }
  return p;
}
