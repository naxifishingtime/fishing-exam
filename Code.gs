/**
 * @OnlyCurrentDoc
 */
/**
 * 낚시능력시험 순위표 - 구글 Apps Script
 * 구글 스프레드시트의 [확장 프로그램 > Apps Script]에 이 파일 내용을 통째로 붙여 넣고
 * [배포 > 새 배포 > 웹 앱]으로 배포하세요. (설치 안내서 참고)
 */
const SHEET_NAME = '기록';
const LEVELS = ['beginner', 'expert', 'master'];
const TOP = 10;
const HEADER = ['시각', '단계', '이름', '점수', '원점수', '감점', '걸린 시간(초)', '정답 수', '문항 수', '등급', '기기 ID'];

function sheet_() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(SHEET_NAME);
    sh.appendRow(HEADER);
    sh.setFrozenRows(1);
  }
  return sh;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function int_(v, min, max) {
  const n = Math.round(Number(v));
  if (!isFinite(n) || n < min || n > max) throw new Error('bad number');
  return n;
}

// 시트 수식으로 해석되지 않도록 이름 정리
function cleanName_(v) {
  let s = String(v || '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 12);
  s = s.replace(/^[=+\-@\t\r]+/, '').trim();
  if (!s) throw new Error('bad name');
  return s;
}

/** 순위 계산: 기기마다 최고 기록 하나. 점수 높은 순, 같으면 빠른 순, 같으면 먼저 한 순 */
function board_(level) {
  const sh = sheet_();
  const last = sh.getLastRow();
  if (last < 2) return [];
  const rows = sh.getRange(2, 1, last - 1, HEADER.length).getValues();
  const best = {};
  rows.forEach(function (r) {
    if (r[1] !== level || r[10] === '') return;
    const e = { at: new Date(r[0]).getTime() || 0, name: String(r[2]), score: Number(r[3]), sec: Number(r[6]), grade: String(r[9]), device: String(r[10]) };
    const b = best[e.device];
    if (!b || e.score > b.score || (e.score === b.score && e.sec < b.sec)) best[e.device] = e;
    else if (b) b.name = e.name; // 최근에 쓴 이름으로 표시
  });
  return Object.keys(best).map(function (k) { return best[k]; })
    .sort(function (a, b) { return b.score - a.score || a.sec - b.sec || a.at - b.at; });
}

function doGet(e) {
  const p = (e && e.parameter) || {};
  const level = LEVELS.indexOf(p.level) >= 0 ? p.level : 'beginner';
  const device = String(p.device || '');
  const all = board_(level);
  const myIdx = device ? all.findIndex(function (r) { return r.device === device; }) : -1;
  return json_({
    ok: true,
    total: all.length,
    myRank: myIdx + 1,
    myBest: myIdx >= 0 ? { score: all[myIdx].score, sec: all[myIdx].sec } : null,
    rows: all.slice(0, TOP).map(function (r) { return { name: r.name, score: r.score, sec: r.sec, grade: r.grade, me: r.device === device }; })
  });
}

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (LEVELS.indexOf(d.level) < 0) throw new Error('bad level');
    const device = String(d.device || '').replace(/[^a-z0-9]/gi, '').slice(0, 40);
    if (!device) throw new Error('bad device');
    const total = int_(d.total, 1, 100);
    const correct = int_(d.correct, 0, total);
    const raw = int_(d.raw, 0, 100);
    const penalty = int_(d.penalty, 0, 1000);
    const score = int_(d.score, 0, 100);
    const sec = int_(d.sec, 1, 7200);
    if (raw !== Math.round(correct / total * 100) || score !== Math.max(0, raw - penalty)) throw new Error('bad score');
    const row = [new Date(), d.level, cleanName_(d.name), score, raw, penalty, sec, correct, total, String(d.grade || '').slice(0, 10), device];
    const lock = LockService.getScriptLock();
    lock.waitLock(10000);
    try { sheet_().appendRow(row); } finally { lock.releaseLock(); }
    const all = board_(d.level);
    const idx = all.findIndex(function (r) { return r.device === device; });
    return json_({ ok: true, myRank: idx + 1 });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}
