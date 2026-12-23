import { test } from "node:test";
import assert from "node:assert/strict";
import { clickableLink, commentPieces } from "./comment-links.ts";

test("YouTube, TikTok, Instagram and Bible sites are clickable", () => {
  for (const link of [
    "https://www.youtube.com/watch?v=abc",
    "https://youtu.be/abc",
    "https://m.youtube.com/watch?v=abc",
    "https://www.tiktok.com/@church/video/1",
    "https://instagram.com/p/xyz",
    "https://www.biblegateway.com/passage/?search=John+3",
    "www.bible.com/bible/111/JHN.3.NIV",
    "https://biblehub.com/john/3-16.htm",
  ]) {
    assert.ok(clickableLink(link), link);
  }
});

test("every other address stays plain words", () => {
  for (const link of [
    "https://example.com",
    "https://youtube.com.evil.example/watch",
    "https://notyoutube.com/x",
    "javascript:alert(1)",
    "https://user:pass@youtube.com/",
    "https://youtube.com:8443/",
    "http://192.168.0.1/",
  ]) {
    assert.equal(clickableLink(link), "", link);
  }
});

test("a comment is cut into words and links, keeping the full stop out of the link", () => {
  const pieces = commentPieces("Watch https://youtu.be/abc. Not this https://example.com ok");
  assert.deepEqual(pieces, [
    { text: "Watch " },
    { text: "https://youtu.be/abc", href: "https://youtu.be/abc" },
    { text: ". Not this " },
    { text: "https://example.com" },
    { text: " ok" },
  ]);
});
