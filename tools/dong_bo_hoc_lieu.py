#!/usr/bin/env python3
"""
ĐỒNG BỘ HỌC LIỆU VÀO WEBSITE – HỌC TOEIC CÙNG THẦY TRẦN BẰNG
=============================================================

Đọc thư mục học liệu gốc (có cả đáp án) và tạo ra:

1. Bản CÔNG KHAI trong website:  data/<TEN_THU_MUC_KHOA>/
     danh_sach_buoi.json              (sao chép nguyên văn)
     <thu_muc_buoi>/de_bai.json       (sao chép nguyên văn, chỉ buổi hợp lệ)
     kiem_tra_du_lieu.json            (báo cáo kiểm tra: buổi nào mở được, lỗi gì, ID câu nào)
   KHÔNG sao chép dap_an.json, Dap_an.md, file Word hay bất kỳ file đáp án nào.

2. File đáp án để nhập vào sheet DAP_AN của Google Spreadsheet (CSV UTF-8),
   ghi ra NGOÀI thư mục website. Công cụ từ chối ghi file đáp án vào trong repo
   vì repo/website là công khai.

Cách dùng (chỉ cần Python 3, không cài thêm gì):

    python3 tools/dong_bo_hoc_lieu.py \
        --nguon "/duong/dan/KHOA_NGU_PHAP_25_BUOI" \
        --dap-an-ra "/duong/dan/ngoai/repo/DAP_AN_KHOA_NGU_PHAP.csv"

Tùy chọn:
    --web   Thư mục gốc website (mặc định: thư mục cha của tools/)

Không sửa, đổi tên hay xóa bất kỳ file nào trong thư mục học liệu gốc.
"""

import argparse
import csv
import datetime as _dt
import json
import os
import re
import shutil
import sys

# ---------------------------------------------------------------------------
# Bộ đọc tương thích: các tên trường / cách biểu diễn có thể gặp
# ---------------------------------------------------------------------------
TYPE_ALIASES = {
    "multiple_choice": "multiple_choice", "mcq": "multiple_choice", "mc": "multiple_choice",
    "trac_nghiem": "multiple_choice",
    "fill_blank": "fill_blank", "fill": "fill_blank", "fill_in": "fill_blank", "gap_fill": "fill_blank",
    "short_answer": "fill_blank", "tu_dien": "fill_blank",
    "translation": "translation", "translate": "translation", "vi_en": "translation", "dich": "translation",
}
TYPE_LABEL = {"multiple_choice": "trắc nghiệm", "fill_blank": "tự điền", "translation": "dịch Việt–Anh"}
# Trường đáp án không được xuất hiện trong de_bai.json (file công khai)
ANSWER_FIELDS_IN_QUESTION = {"correct_option", "correct", "answer", "answers", "accepted_answers",
                             "explanation", "key", "solution"}
LETTERS = "ABCDEFGH"


def norm_type(t):
    return TYPE_ALIASES.get(str(t or "").strip().lower().replace("-", "_").replace(" ", "_"))


def norm_options(opts):
    """Trả về list [(id, text)] hoặc None nếu sai cấu trúc."""
    out = []
    if isinstance(opts, dict):
        for k, v in opts.items():
            if not isinstance(v, (str, int, float)):
                return None
            out.append((str(k).strip().upper(), str(v)))
    elif isinstance(opts, list):
        for i, o in enumerate(opts):
            if isinstance(o, dict):
                oid = o.get("id", o.get("key", o.get("label")))
                text = o.get("text", o.get("value", o.get("content")))
                if oid is None or text is None:
                    return None
                out.append((str(oid).strip().upper(), str(text)))
            elif isinstance(o, (str, int, float)) and i < len(LETTERS):
                out.append((LETTERS[i], str(o)))
            else:
                return None
    else:
        return None
    return out


def as_list(v):
    if v is None:
        return []
    if isinstance(v, list):
        return [str(x).strip() for x in v if str(x).strip()]
    s = str(v).strip()
    return [s] if s else []


def read_json(path):
    with open(path, "r", encoding="utf-8-sig") as f:
        return json.load(f)


# ---------------------------------------------------------------------------
# Kiểm tra một buổi
# ---------------------------------------------------------------------------
def check_lesson(src_root, entry):
    lid = str(entry.get("lesson_id") or "").strip()
    folder = str(entry.get("folder") or "").strip()
    rep = {
        "lesson_id": lid,
        "number": entry.get("number"),
        "title": entry.get("title"),
        "folder": folder,
        "status": entry.get("status"),
        "available": False,
        "reasons": [],     # lỗi khiến buổi chưa khả dụng
        "warnings": [],    # cảnh báo, buổi vẫn mở được
        "counts": {"multiple_choice": 0, "fill_blank": 0, "translation": 0},
        "teacher_review": {"fill_blank": 0, "translation": 0},
    }
    result = {"report": rep, "de_path": None, "answer_rows": []}

    if not lid:
        rep["reasons"].append("danh_sach_buoi.json thiếu lesson_id.")
    if not folder:
        rep["reasons"].append("danh_sach_buoi.json thiếu folder.")
        return result
    if folder != os.path.basename(folder) or folder in (".", ".."):
        rep["reasons"].append("Tên folder không hợp lệ: " + folder)
        return result
    if entry.get("status") != "ready":
        rep["reasons"].append("Trạng thái trong danh_sach_buoi.json là \"%s\" (chỉ mở buổi \"ready\")." % entry.get("status"))

    ldir = os.path.join(src_root, folder)
    if not os.path.isdir(ldir):
        rep["reasons"].append("Không tìm thấy thư mục " + folder)
        return result
    de_path = os.path.join(ldir, "de_bai.json")
    da_path = os.path.join(ldir, "dap_an.json")
    if not os.path.isfile(de_path):
        rep["reasons"].append("Thiếu de_bai.json")
    if not os.path.isfile(da_path):
        rep["reasons"].append("Thiếu dap_an.json")
    if not (os.path.isfile(de_path) and os.path.isfile(da_path)):
        return result

    try:
        de = read_json(de_path)
    except Exception as e:  # noqa: BLE001
        rep["reasons"].append("de_bai.json sai cú pháp JSON: %s" % e)
        return result
    try:
        da = read_json(da_path)
    except Exception as e:  # noqa: BLE001
        rep["reasons"].append("dap_an.json sai cú pháp JSON: %s" % e)
        return result

    if not isinstance(de, dict) or not isinstance(de.get("questions"), list):
        rep["reasons"].append("de_bai.json thiếu mảng questions.")
        return result
    answers = da.get("answers") if isinstance(da, dict) else None
    if isinstance(answers, dict):  # biến thể: answers dạng {id: {...}}
        answers = [dict(v, id=v.get("id", k)) for k, v in answers.items() if isinstance(v, dict)]
    if not isinstance(answers, list):
        rep["reasons"].append("dap_an.json thiếu mảng answers.")
        return result

    if lid and str(de.get("lesson_id", "")).strip() != lid:
        rep["reasons"].append("lesson_id trong de_bai.json (%s) khác danh_sach_buoi.json (%s)." % (de.get("lesson_id"), lid))
    if lid and str(da.get("lesson_id", "")).strip() != lid:
        rep["reasons"].append("lesson_id trong dap_an.json (%s) khác danh_sach_buoi.json (%s)." % (da.get("lesson_id"), lid))

    # --- Câu hỏi ---
    questions = {}
    for i, q in enumerate(de["questions"]):
        where = "câu thứ %d" % (i + 1)
        if not isinstance(q, dict):
            rep["reasons"].append("de_bai.json: %s không phải object." % where)
            continue
        qid = str(q.get("id") or "").strip()
        if not qid:
            rep["reasons"].append("de_bai.json: %s thiếu id." % where)
            continue
        if qid in questions:
            rep["reasons"].append("de_bai.json: trùng id %s." % qid)
            continue
        leaked = sorted(ANSWER_FIELDS_IN_QUESTION.intersection(q.keys()))
        if leaked:
            rep["reasons"].append("de_bai.json: câu %s chứa trường đáp án (%s) – không được công khai." % (qid, ", ".join(leaked)))
        t = norm_type(q.get("type"))
        if not t:
            rep["reasons"].append("de_bai.json: câu %s có type không hỗ trợ: %r." % (qid, q.get("type")))
            continue
        prompt = q.get("prompt", q.get("question"))
        if not isinstance(prompt, str) or not prompt.strip():
            rep["reasons"].append("de_bai.json: câu %s thiếu prompt." % qid)
            continue
        opts = None
        if t == "multiple_choice":
            opts = norm_options(q.get("options"))
            if not opts or len(opts) < 2:
                rep["reasons"].append("de_bai.json: câu trắc nghiệm %s thiếu hoặc sai options." % qid)
                continue
            if len({o[0] for o in opts}) != len(opts):
                rep["reasons"].append("de_bai.json: câu %s có mã lựa chọn bị trùng." % qid)
                continue
        questions[qid] = {"type": t, "prompt": prompt.strip(), "options": opts}
        rep["counts"][t] += 1

    declared = de.get("question_count")
    if isinstance(declared, int) and declared != len(de["questions"]):
        rep["warnings"].append("question_count = %d nhưng có %d câu." % (declared, len(de["questions"])))

    # --- Đáp án ---
    amap = {}
    for i, a in enumerate(answers):
        if not isinstance(a, dict) or not str(a.get("id") or "").strip():
            rep["reasons"].append("dap_an.json: mục thứ %d thiếu id." % (i + 1))
            continue
        aid = str(a["id"]).strip()
        if aid in amap:
            rep["reasons"].append("dap_an.json: trùng id %s." % aid)
            continue
        amap[aid] = a

    missing = [q for q in questions if q not in amap]
    extra = [a for a in amap if a not in questions]
    if missing:
        rep["reasons"].append("Câu có trong đề nhưng không có đáp án: " + ", ".join(missing))
    if extra:
        rep["warnings"].append("Đáp án không có câu hỏi tương ứng (bỏ qua): " + ", ".join(extra))

    rows = []
    for qid, q in questions.items():
        a = amap.get(qid)
        if a is None:
            continue
        note = str(a.get("target_rule") or a.get("target_tense") or a.get("note") or "").strip()
        expl = str(a.get("explanation") or "").strip()
        grading = str(a.get("grading") or "").strip()
        accepted = as_list(a.get("accepted_answers")) or as_list(a.get("answers"))
        content = q["prompt"]
        if q["type"] == "multiple_choice":
            content += " | " + " | ".join("%s. %s" % o for o in q["options"])
            co = str(a.get("correct_option") or a.get("correct") or "").strip().upper()
            if not co:
                rep["reasons"].append("Câu %s thiếu correct_option." % qid)
                continue
            texts = dict(q["options"])
            if co not in texts:
                rep["reasons"].append("Câu %s: correct_option \"%s\" không có trong options." % (qid, co))
                continue
            rows.append([lid, qid, co, note, "multiple_choice", "auto", expl,
                         str(a.get("answer") or texts[co]), content])
        elif q["type"] == "fill_blank":
            if not accepted:
                accepted = as_list(a.get("answer"))
            if grading == "teacher_review" or not accepted:
                mode = "teacher_review"
                rep["teacher_review"]["fill_blank"] += 1
                if not accepted:
                    rep["warnings"].append("Câu %s không có đáp án tự điền – sẽ chờ giáo viên chấm." % qid)
            else:
                mode = grading or "normalized_match"
            if any("|" in x for x in accepted):
                rep["reasons"].append("Câu %s: đáp án chứa ký tự | (trùng ký tự phân cách)." % qid)
                continue
            rows.append([lid, qid, " | ".join(accepted), note, "fill_blank", mode, expl, "", content])
        else:  # translation: luôn để giáo viên chấm
            samples = accepted or as_list(a.get("answer"))
            rep["teacher_review"]["translation"] += 1
            rows.append([lid, qid, " | ".join(samples), note, "translation", "teacher_review", expl, "", content])

    if not questions:
        rep["reasons"].append("Buổi không có câu hỏi hợp lệ nào.")

    rep["available"] = not rep["reasons"]
    result["de_path"] = de_path
    result["answer_rows"] = rows
    return result


# ---------------------------------------------------------------------------
def inside(child, parent):
    child, parent = os.path.realpath(child), os.path.realpath(parent)
    return child == parent or child.startswith(parent + os.sep)


def main(argv=None):
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Đồng bộ học liệu vào website (không công khai đáp án).")
    ap.add_argument("--nguon", required=True, help="Thư mục gốc học liệu, ví dụ KHOA_NGU_PHAP_25_BUOI")
    ap.add_argument("--web", default=os.path.dirname(here), help="Thư mục gốc website")
    ap.add_argument("--dap-an-ra", required=True, help="Đường dẫn file CSV đáp án (phải nằm NGOÀI thư mục website)")
    args = ap.parse_args(argv)

    src = os.path.abspath(args.nguon)
    web = os.path.abspath(args.web)
    out_csv = os.path.abspath(args.dap_an_ra)
    if inside(out_csv, web):
        sys.exit("LỖI: file đáp án phải nằm ngoài thư mục website (%s) vì website/repo là công khai." % web)
    list_path = os.path.join(src, "danh_sach_buoi.json")
    if not os.path.isfile(list_path):
        sys.exit("LỖI: không tìm thấy danh_sach_buoi.json trong " + src)

    lessons = read_json(list_path)
    if isinstance(lessons, dict):
        lessons = lessons.get("lessons") or lessons.get("buoi") or []
    if not isinstance(lessons, list):
        sys.exit("LỖI: danh_sach_buoi.json phải là một mảng các buổi.")

    course_dir_name = os.path.basename(src.rstrip(os.sep))
    if not re.match(r"^[A-Za-z0-9_\-]+$", course_dir_name):
        sys.exit("LỖI: tên thư mục khóa chỉ nên gồm chữ, số, _ và -: " + course_dir_name)
    dst = os.path.join(web, "data", course_dir_name)
    if not inside(dst, os.path.join(web, "data")):
        sys.exit("LỖI: đường dẫn đích không hợp lệ.")

    # Thư mục đích là bản sinh tự động: làm mới hoàn toàn để không còn file cũ.
    if os.path.isdir(dst):
        shutil.rmtree(dst)
    os.makedirs(dst)
    shutil.copyfile(list_path, os.path.join(dst, "danh_sach_buoi.json"))

    reports, all_rows, seen_ids = [], [], set()
    for entry in lessons:
        if not isinstance(entry, dict):
            continue
        r = check_lesson(src, entry)
        rep = r["report"]
        if rep["lesson_id"] in seen_ids:
            rep["reasons"].append("lesson_id bị trùng trong danh_sach_buoi.json.")
            rep["available"] = False
        seen_ids.add(rep["lesson_id"])
        if rep["available"]:
            os.makedirs(os.path.join(dst, rep["folder"]), exist_ok=True)
            shutil.copyfile(r["de_path"], os.path.join(dst, rep["folder"], "de_bai.json"))
            all_rows.extend(r["answer_rows"])
        reports.append(rep)

    report = {
        "generated_at": _dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "course_folder": course_dir_name,
        "note": "File sinh tự động bởi tools/dong_bo_hoc_lieu.py. Không chứa đáp án.",
        "lessons": reports,
    }
    with open(os.path.join(dst, "kiem_tra_du_lieu.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)

    os.makedirs(os.path.dirname(out_csv) or ".", exist_ok=True)
    with open(out_csv, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(["Mã chuyên đề", "Mã câu", "Đáp án", "Ghi chú", "Loại câu", "Cách chấm",
                    "Giải thích", "Đáp án (nội dung)", "Nội dung câu hỏi"])
        w.writerows(all_rows)

    ok = [r for r in reports if r["available"]]
    print("Khóa: %s – %d buổi, %d buổi khả dụng, %d dòng đáp án." % (course_dir_name, len(reports), len(ok), len(all_rows)))
    for r in reports:
        if not r["available"]:
            print("  [CHƯA MỞ] %s %s: %s" % (r["lesson_id"], r["folder"], " | ".join(r["reasons"])))
        for wmsg in r["warnings"]:
            print("  [CẢNH BÁO] %s: %s" % (r["lesson_id"], wmsg))
    print("Đã ghi: %s" % dst)
    print("File đáp án (nhập vào sheet DAP_AN): %s" % out_csv)


if __name__ == "__main__":
    main()
