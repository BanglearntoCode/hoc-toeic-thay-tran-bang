/* Dữ liệu giả dùng chung: một học sinh có lượt đã nộp ở mọi khóa, dựng từ đúng đề trong repo. */
const fs = require("fs"), path = require("path"), R = path.resolve(__dirname, "../.."), { PROFILE } = require("./lib.cjs");
const J = (p) => JSON.parse(fs.readFileSync(path.join(R, p)));
const T = "data/KHOA_LUYEN_DE_TOEIC/", G = "KHOA_NGU_PHAP_25_BUOI", IP = "ttb:ielts:v2:", day = (n) => new Date(Date.UTC(2026, 11, n, 3)).toISOString();
const me = { name: PROFILE.name, className: "TOEIC GEN 1" }, pp = `${PROFILE.id}:${encodeURIComponent(PROFILE.classCode)}`;
const src = (f) => fs.readFileSync(path.join(R, f), "utf8");
const partV = (n) => /DATA_VERSION = "([^"]+)"/.exec(src(`assets/js/toeic/parts/part-${n}.js`))[1];
const NOT = (k) => (k === "A" ? "B" : "A");

async function seed() {
  const s = {}, K = {};
  // Ngữ pháp: đề thật B01, khóa giả
  const list = J(`data/${G}/danh_sach_buoi.json`), de = J(`data/${G}/${list[0].folder}/de_bai.json`), mc = de.questions.filter((q) => /multiple/.test(q.type))[0], fb = de.questions.filter((q) => /fill/.test(q.type))[0], tr = de.questions.filter((q) => /trans/.test(q.type))[0];
  const it = (a, b, c) => [{ id: mc.id, type: "multiple_choice", answer: a, status: a === "C" ? "correct" : "wrong", correctOption: "C", explanation: "LOI_GIAI_GIA" }, { id: fb.id, type: "fill_blank", answer: b, status: b ? (b === "dap an" ? "correct" : "wrong") : "blank", accepted: ["dap an"] }, { id: tr.id, type: "translation", answer: c, status: "pending" }];
  const at = (id, d, items) => ({ attemptId: id, formatLabel: "Đề 30 câu", submittedAt: day(d), scores: { total: 3, answered: 2, unanswered: 1, pending: 1, multiple_choice: { count: 1, correct: 0, graded: 1, pending: 0 }, fill_blank: { count: 1, correct: 0, graded: 1, pending: 0 }, translation: { count: 1, answered: 1, pending: 1 }, provisional: { correct: 0, total: 2, percent: 0 } }, items });
  s["tb-lesson-profiles-v1"] = { v: 1, active: "hs-a", list: [{ id: "hs-a", ...me }] };
  s[`tb-lesson-history-v1-${G}-B01-hs-a`] = { v: 1, attempts: [at("g1", 1, it("A", "sai", "x")), at("g2", 2, it("B", "", "x"))] };
  // TOEIC
  for (const n of [1, 2, 3, 4]) {
    const d = J(`${T}LISTENING/PART_${n}/test_01/data.json`), q = d.questions[0], ids = d.questions.map((x) => x.id), results = {}, answers = {};
    d.questions.forEach((x) => { results[x.id] = "correct"; answers[x.id] = x.correctAnswer; }); results[q.id] = "wrong"; answers[q.id] = NOT(q.correctAnswer); K["p" + n] = q.correctAnswer;
    const a = { attemptId: "p" + n, testId: `P${n}_T01`, mode: "full", dataVersion: partV(n), submittedAt: day(3), ids, answers, results, student: me };
    s["tb-toeic-history-v1-TOEIC_L_P" + n] = { [`P${n}_T01`]: [n === 1 ? { ...a, correct: 9, wrong: 1, blank: 0, total: 10, percent: 90 } : { ...a, graded: true, answerStatus: d.answerStatus, score: { correct: 29, wrong: 1, blank: 0, total: 30, percent: 96.7 } }] };
  }
  for (const n of [5, 6, 7]) {
    const q = J(`${T}READING/PART_${n}/test_01/questions.json`), k = J(`${T}READING/PART_${n}/test_01/answers.json`).answers, status = {}, picks = {}, optOrder = {};
    const bad = n === 6 ? Object.keys(k).find((id) => k[id].needsReview) : q.questions[0].id;
    q.questions.forEach((x) => { status[x.id] = "correct"; picks[x.id] = k[x.id].correctAnswer; optOrder[x.id] = ["C", "A", "D", "B"]; }); status[bad] = "wrong"; picks[bad] = NOT(k[bad].correctAnswer); K["p" + n] = k[bad].correctAnswer;
    const mk = (id, d, version) => ({ attemptId: id, testId: q.testId, version, mode: "full", startedAt: day(d), elapsedMs: 1000, settings: {}, flags: {}, order: q.questions.map((x) => x.id), passages: (q.passages || []).map((x) => x.id), submittedAt: day(d), picks, status, optOrder, student: me, score: { correct: 1, wrong: 1, blank: 0, total: 2, percent: 50 } });
    s["tb-toeic-history-v1-TOEIC_R_P" + n] = { [q.testId]: [mk("p" + n, 4, q.version), ...(n === 7 ? [mk("p7cu", 5, "phien-ban-cu")] : [])] };
  }
  s["tb-toeic-history-v1-TOEIC_R_P5"].P5_T01.push({ ...s["tb-toeic-history-v1-TOEIC_R_P5"].P5_T01[0], attemptId: "ban-khac", student: { name: "Bạn Khác", className: "TOEIC GEN 1" } });
  // IELTS Reading: bài có cặp chọn hai
  const { score } = await import(path.join(R, "ielts/js/grading-p23.mjs"));
  const dir = "ielts/reading-p2/data/reading/passage-2/", idx = J(dir + "index.json");
  const meta = idx.lessons.find((l) => J(dir + l.file).questionGroups.some((g) => g.type === "choose_two")), L = J(dir + meta.file);
  const g2 = L.questionGroups.find((g) => g.type === "choose_two"), g1 = L.questionGroups.find((g) => g.type !== "choose_two"), answers = {};
  L.questionGroups.forEach((g) => g.questions.forEach((q, i) => { answers[q.id] = g.type === "choose_two" ? g.unorderedAnswers[i] : (q.acceptedAnswers || [])[0]; }));
  delete answers[g2.questions[1].id]; delete answers[g1.questions[0].id];
  K.r1 = g1.questions[0].id; K.r2 = g2.questions.map((q) => q.id); K.r2key = g2.unorderedAnswers;
  s[`${IP}attempt:${pp}:${meta.id}:r${L.revision}:practice:r1`] = { v: 2, kind: "full", attemptNo: 1, attemptId: "r1", passageId: "passage-2", lessonId: meta.id, lessonTitle: L.title, revision: L.revision, mode: "practice", submittedAt: day(6), answers, result: score(L, answers) };
  s[`${IP}attempt:${pp}:${meta.id}:r${L.revision}:retry:r1b`] = { v: 2, kind: "retry", attemptId: "r1b", parentAttemptId: "r1", passageId: "passage-2", lessonId: meta.id, lessonTitle: L.title, revision: L.revision, mode: "retry", submittedAt: day(7), answers: {}, result: { correct: 0, total: 1, rows: [{ id: K.r2[1], number: g2.questions[1].number, type: "choose_two", status: "blank" }] } };
  // IELTS Listening: Section có nhóm chọn nhiều đáp án
  const ld = "ielts/data/ielts-listening/", find = () => { for (const n of [2, 3]) { const ix = J(`${ld}section-${n}/index.json`); for (const t of ix.tests) { const q = J(`${ld}section-${n}/${t.questionsPath}`), g = q.groups.find((x) => x.questions.every((y) => y.inputType === "checkbox_group")), h = q.groups.find((x) => x.questions.every((y) => y.inputType !== "checkbox_group")); if (g && h) return { n, t, q, g, h, v: ix.schemaVersion }; } } };
  const l = find(); K.l = l; const la = J(`${ld}section-${l.n}/${l.t.answersPath}`); K.lk = Object.fromEntries(la.items.flatMap((x) => x.questionNumbers.map((n) => [n, x.acceptedAnswers])));
  s[`ieltsListening:v1:${PROFILE.id}:${l.t.id}:history`] = [{ attemptId: "l1", testId: l.t.id, section: l.n, sectionId: "section-" + l.n, title: l.t.title, submittedAt: day(8), status: "scored", correctCount: 7, maxScore: 10, dbVersion: l.v, responses: { [l.g.id]: [K.lk[l.g.questionNumbers[0]][0]] },
    wrongQuestions: [l.h.questionNumbers[0]], unansweredQuestions: [], groupResults: [{ groupId: l.g.id, questionNumbers: l.g.questionNumbers, correctCount: 1, missing: 1, unanswered: 1 }] }];
  // Luyện nghe
  const nl = J("data/listening-a1-b2/a1/lessons/a1-u01-l01.json"), nid = nl.groups[0].questions.map((q) => q.id);
  s["listening-a1-b2:profiles"] = [{ id: "ln-1", name: PROFILE.name, classCode: "TOEIC GEN 1" }]; s["listening-a1-b2:active-profile"] = JSON.stringify("ln-1");
  s["listening-a1-b2:2.0.0:ln-1:a1-u01-l01:history"] = [{ submissionId: "n1", mode: "full", correct: nid.length - 1, total: nid.length, score: 9, wrongIds: [nid[0]], scoredIds: nid, responses: { [nid[0]]: "999" }, submittedAt: day(9) }]; K.n = nl.answers[nid[0]][0];
  // Writing không được vào sổ tay
  s["ielts:writing:v1:attempt:" + PROFILE.id + ":task-2:wt2-01:w1"] = { attemptId: "w1", lessonId: "wt2-01", lessonTitle: "Online learning", essay: "a b", wordCount: 2, submittedAt: day(9) };
  return { s, K, mc, fb };
}
module.exports = { seed, J, G, T, day, R, partV, src };
