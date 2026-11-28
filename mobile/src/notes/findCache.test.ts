import { test } from "node:test";
import assert from "node:assert/strict";
import { openFindCache } from "./findCache.ts";
import { memoryFs } from "./store.ts";

/** PDF 크기를 알려 주는 메모리 파일 */
function fsWithPdf(size: number) {
  const fs = memoryFs();
  let n = size;
  return { fs: { ...fs, fileSize: async () => n }, files: fs.files, setSize: (v: number) => (n = v) };
}

test("찾기 저장: 글자 인식한 쪽을 저장했다가 다시 열면 그대로", async () => {
  const { fs, files } = fsWithPdf(1000);
  const c = await openFindCache(fs, "n1");
  assert.equal(c.get(3), undefined);
  c.set(3, "정답 및 해설");
  c.set(4, ""); // 글이 없는 쪽도 기억 (다시 읽지 않게)
  await c.flush();
  assert.ok(files.has("notebooks/n1/findText.json"));
  const d = await openFindCache(fs, "n1");
  assert.equal(d.get(3), "정답 및 해설");
  assert.equal(d.get(4), "");
  assert.equal(d.get(5), undefined);
});

test("찾기 저장: PDF가 바뀌면(크기가 다르면)·읽는 방법이 바뀌면 버린다, 깨진 파일도 처음부터", async () => {
  const { fs, files, setSize } = fsWithPdf(1000);
  const c = await openFindCache(fs, "n1");
  c.set(0, "가나다");
  await c.flush();
  setSize(2000);
  assert.equal((await openFindCache(fs, "n1")).get(0), undefined);
  files.set("notebooks/n1/findText.json", JSON.stringify({ size: 2000, pages: { 0: "예전 방법" } })); // 버전 없는 예전 파일
  assert.equal((await openFindCache(fs, "n1")).get(0), undefined);
  files.set("notebooks/n1/findText.json", "{깨짐");
  assert.equal((await openFindCache(fs, "n1")).get(0), undefined);
});

test("찾기 저장: 새로 읽은 쪽이 없으면 쓰지 않는다", async () => {
  const { fs, files } = fsWithPdf(1);
  const c = await openFindCache(fs, "n2");
  await c.flush();
  assert.equal(files.has("notebooks/n2/findText.json"), false);
});
