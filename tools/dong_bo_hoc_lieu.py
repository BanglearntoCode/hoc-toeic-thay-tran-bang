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

Hỗ trợ NHIỀU KHÓA HỌC độc lập: mỗi khóa đồng bộ vào thư mục riêng data/<MA_KHOA>/,
không bao giờ ghi/xóa dữ liệu của khóa khác.

Cách dùng (chỉ cần Python 3, không cài thêm gì):

  Đồng bộ TOÀN BỘ một khóa (thư mục nguồn chứa mọi buổi đã có học liệu):

    python3 tools/dong_bo_hoc_lieu.py --khoa grammar \
        --nguon "/duong/dan/KHOA_NGU_PHAP_25_BUOI" \
        --dap-an-ra "/duong/dan/ngoai/repo/DAP_AN_KHOA_NGU_PHAP.csv"

    python3 tools/dong_bo_hoc_lieu.py --khoa tenses \
        --nguon "/duong/dan/KHOA_LUYEN_12_THI" \
        --dap-an-ra "/duong/dan/ngoai/repo/DAP_AN_KHOA_LUYEN_12_THI.csv"

  Cập nhật TỪNG PHẦN (chỉ một số buổi, giữ nguyên các buổi khác trên website):

    python3 tools/dong_bo_hoc_lieu.py --khoa tenses --chi-buoi B03 \
        --nguon "/duong/dan/KHOA_LUYEN_12_THI" \
        --dap-an-ra "/duong/dan/ngoai/repo/DAP_AN_KHOA_LUYEN_12_THI_B03.csv"

Tùy chọn:
    --khoa       Khóa học: grammar | tenses | hoặc mã thư mục khóa (KHOA_...). Quyết định thư mục đích
                 data/<MA_KHOA>/. Bỏ trống = cách dùng cũ: lấy tên thư mục nguồn làm thư mục đích.
    --chi-buoi   Danh sách mã buổi cần cập nhật, ngăn bằng dấu phẩy (ví dụ B01,B02). Các buổi khác giữ nguyên.
    --cho-phep-dong-buoi
                 Cho phép đồng bộ toàn bộ làm một buổi ĐANG MỞ trên website bị đóng lại/bị xóa
                 (mặc định công cụ dừng lại để tránh mất buổi đã có dữ liệu).
    --web        Thư mục gốc website (mặc định: thư mục cha của tools/)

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
        if entry.get("status") == "updating":
            return result  # buổi đang cập nhật: chưa cần có thư mục học liệu, giữ "Đang cập nhật" trên website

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
# Các khóa học đã biết. Thêm khóa mới: thêm một dòng (mã ngắn → tên thư mục trong data/).
KNOWN_COURSES = {
    "grammar": "KHOA_NGU_PHAP_25_BUOI",
    "tenses": "KHOA_LUYEN_12_THI",
}
# Trường hiển thị được giữ lại từ bản website khi danh_sach_buoi.json nguồn chưa có
DISPLAY_FIELDS = ("title_en", "label", "kind")
LIST_NAME = "danh_sach_buoi.json"
REPORT_NAME = "kiem_tra_du_lieu.json"
CSV_HEADER = ["Mã chuyên đề", "Mã câu", "Đáp án", "Ghi chú", "Loại câu", "Cách chấm",
              "Giải thích", "Đáp án (nội dung)", "Nội dung câu hỏi"]


def inside(child, parent):
    child, parent = os.path.realpath(child), os.path.realpath(parent)
    return child == parent or child.startswith(parent + os.sep)


def load_list(path):
    lessons = read_json(path)
    if isinstance(lessons, dict):
        lessons = lessons.get("lessons") or lessons.get("buoi") or []
    if not isinstance(lessons, list):
        raise ValueError("danh_sach_buoi.json phải là một mảng các buổi: " + path)
    return [x for x in lessons if isinstance(x, dict)]


def number_key(entry):
    try:
        return float(entry.get("number"))
    except (TypeError, ValueError):
        return 0.0


def merge_display(src_entry, old_entry):
    """Giữ tên tiếng Anh/nhãn của bản website nếu danh sách nguồn chưa có các trường này."""
    out = dict(src_entry)
    if old_entry:
        for f in DISPLAY_FIELDS:
            if (out.get(f) in (None, "")) and old_entry.get(f) not in (None, ""):
                out[f] = old_entry[f]
    return out


def write_json(path, data):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=2)
        f.write("\n")


def write_csv(path, rows):
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.writer(f)
        w.writerow(CSV_HEADER)
        w.writerows(rows)


def print_report(reports):
    updating = [r["lesson_id"] for r in reports if not r["available"] and r.get("status") == "updating"]
    if updating:
        print("  [ĐANG CẬP NHẬT] %s" % ", ".join(updating))
    for r in reports:
        if not r["available"] and r.get("status") != "updating":
            print("  [CHƯA MỞ] %s %s: %s" % (r["lesson_id"], r["folder"], " | ".join(r["reasons"])))
        for wmsg in r["warnings"]:
            print("  [CẢNH BÁO] %s: %s" % (r["lesson_id"], wmsg))


def resolve_course_dir(khoa, src):
    if khoa:
        name = KNOWN_COURSES.get(khoa.strip().lower(), khoa.strip())
    else:
        name = os.path.basename(src.rstrip(os.sep))  # cách dùng cũ
    if not re.match(r"^[A-Za-z0-9_\-]+$", name):
        sys.exit("LỖI: tên thư mục khóa chỉ nên gồm chữ, số, _ và -: " + name)
    if khoa and name not in KNOWN_COURSES.values():
        print("Lưu ý: khóa \"%s\" chưa có trong KNOWN_COURSES – sẽ ghi vào data/%s/." % (khoa, name))
    return name


def main(argv=None):
    here = os.path.dirname(os.path.abspath(__file__))
    ap = argparse.ArgumentParser(description="Đồng bộ học liệu vào website (không công khai đáp án).")
    ap.add_argument("--nguon", required=True, help="Thư mục gốc học liệu, ví dụ KHOA_LUYEN_12_THI")
    ap.add_argument("--khoa", default="", help="grammar | tenses | mã thư mục khóa. Bỏ trống: dùng tên thư mục nguồn")
    ap.add_argument("--chi-buoi", default="", help="Chỉ cập nhật các buổi này, ví dụ B01,B02 (giữ nguyên buổi khác)")
    ap.add_argument("--cho-phep-dong-buoi", action="store_true",
                    help="Cho phép đồng bộ toàn bộ làm đóng/xóa buổi đang mở trên website")
    ap.add_argument("--web", default=os.path.dirname(here), help="Thư mục gốc website")
    ap.add_argument("--dap-an-ra", required=True, help="Đường dẫn file CSV đáp án (phải nằm NGOÀI thư mục website)")
    args = ap.parse_args(argv)

    src = os.path.abspath(args.nguon)
    web = os.path.abspath(args.web)
    out_csv = os.path.abspath(args.dap_an_ra)
    if inside(out_csv, web):
        sys.exit("LỖI: file đáp án phải nằm ngoài thư mục website (%s) vì website/repo là công khai." % web)
    list_path = os.path.join(src, LIST_NAME)
    if not os.path.isfile(list_path):
        sys.exit("LỖI: không tìm thấy danh_sach_buoi.json trong " + src)
    try:
        lessons = load_list(list_path)
    except Exception as e:  # noqa: BLE001
        sys.exit("LỖI: " + str(e))

    course_dir_name = resolve_course_dir(args.khoa, src)
    data_root = os.path.join(web, "data")
    dst = os.path.join(data_root, course_dir_name)
    if not inside(dst, data_root) or os.path.realpath(dst) == os.path.realpath(data_root):
        sys.exit("LỖI: đường dẫn đích không hợp lệ.")
    if inside(dst, src) or inside(src, dst):
        sys.exit("LỖI: thư mục nguồn và thư mục đích không được lồng nhau.")

    # Bản website hiện tại (nếu có): để giữ tên tiếng Anh, nhãn và bảo vệ các buổi đang mở
    old_list, old_report = [], None
    if os.path.isfile(os.path.join(dst, LIST_NAME)):
        try:
            old_list = load_list(os.path.join(dst, LIST_NAME))
        except Exception:  # noqa: BLE001
            old_list = []
    if os.path.isfile(os.path.join(dst, REPORT_NAME)):
        try:
            old_report = read_json(os.path.join(dst, REPORT_NAME))
        except Exception:  # noqa: BLE001
            old_report = None
    old_by_id = {str(x.get("lesson_id") or "").strip(): x for x in old_list}
    old_rep_by_id = {}
    if isinstance(old_report, dict) and isinstance(old_report.get("lessons"), list):
        old_rep_by_id = {r.get("lesson_id"): r for r in old_report["lessons"] if isinstance(r, dict)}

    only = [x.strip() for x in args.chi_buoi.split(",") if x.strip()]
    if only:
        return partial_sync(src, dst, course_dir_name, lessons, only, old_list, old_by_id, old_report,
                            old_rep_by_id, out_csv)

    # ===================== ĐỒNG BỘ TOÀN BỘ KHÓA =====================
    reports, all_rows, seen_ids, results = [], [], set(), []
    for entry in lessons:
        lid = str(entry.get("lesson_id") or "").strip()
        r = check_lesson(src, entry)
        rep = r["report"]
        if lid in seen_ids:
            rep["reasons"].append("lesson_id bị trùng trong danh_sach_buoi.json.")
            rep["available"] = False
        seen_ids.add(lid)
        reports.append(rep)
        results.append(r)

    # Bảo vệ: không để một buổi đang mở trên website bị đóng hoặc biến mất ngoài ý muốn
    was_open = [lid for lid, r in old_rep_by_id.items() if r.get("available")]
    now_open = {r["lesson_id"] for r in reports if r["available"]}
    lost = [lid for lid in was_open if lid not in now_open]
    if lost and not args.cho_phep_dong_buoi:
        print_report(reports)
        sys.exit("DỪNG LẠI – không thay đổi gì: các buổi đang mở trên website sẽ bị đóng/xóa: %s.\n"
                 "Hãy bổ sung học liệu của các buổi này vào thư mục nguồn, hoặc dùng --chi-buoi để chỉ cập nhật "
                 "một số buổi, hoặc thêm --cho-phep-dong-buoi nếu thật sự muốn đóng." % ", ".join(lost))

    # Ghi vào thư mục tạm rồi mới thay thế: lỗi giữa chừng không làm hỏng bản đang chạy
    tmp = dst + ".tmp_dong_bo"
    if os.path.isdir(tmp):
        shutil.rmtree(tmp)
    os.makedirs(tmp)
    merged_list = [merge_display(e, old_by_id.get(str(e.get("lesson_id") or "").strip())) for e in lessons]
    if merged_list == lessons and isinstance(read_json(list_path), list):
        shutil.copyfile(list_path, os.path.join(tmp, LIST_NAME))  # không cần bổ sung gì: sao chép nguyên văn như cũ
    else:
        write_json(os.path.join(tmp, LIST_NAME), merged_list)
    for r in results:
        rep = r["report"]
        if rep["available"]:
            os.makedirs(os.path.join(tmp, rep["folder"]), exist_ok=True)
            shutil.copyfile(r["de_path"], os.path.join(tmp, rep["folder"], "de_bai.json"))
            all_rows.extend(r["answer_rows"])
    report = {
        "generated_at": _dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "course_folder": course_dir_name,
        "note": "File sinh tự động bởi tools/dong_bo_hoc_lieu.py. Không chứa đáp án.",
        "lessons": reports,
    }
    write_json(os.path.join(tmp, REPORT_NAME), report)
    write_csv(out_csv, all_rows)
    if os.path.isdir(dst):
        shutil.rmtree(dst)  # chỉ thư mục của khóa này
    os.rename(tmp, dst)

    ok = [r for r in reports if r["available"]]
    print("Khóa: %s – %d buổi, %d buổi khả dụng, %d dòng đáp án." % (course_dir_name, len(reports), len(ok), len(all_rows)))
    print_report(reports)
    print("Đã ghi: %s" % dst)
    print("File đáp án (nhập vào sheet đáp án của khóa, chế độ THAY THẾ trang tính): %s" % out_csv)


def partial_sync(src, dst, course_dir_name, lessons, only, old_list, old_by_id, old_report, old_rep_by_id, out_csv):
    """Cập nhật một số buổi: chỉ đụng tới các buổi được chọn, giữ nguyên mọi buổi khác."""
    if not old_list:
        sys.exit("LỖI: chưa có %s trong %s. Lần đầu hãy đồng bộ toàn bộ khóa (bỏ --chi-buoi)." % (LIST_NAME, dst))
    src_by_id = {}
    for e in lessons:
        lid = str(e.get("lesson_id") or "").strip()
        if lid in src_by_id:
            sys.exit("LỖI: lesson_id %s bị trùng trong danh_sach_buoi.json nguồn." % lid)
        src_by_id[lid] = e
    missing = [lid for lid in only if lid not in src_by_id]
    if missing:
        sys.exit("LỖI: không có buổi %s trong danh_sach_buoi.json nguồn." % ", ".join(missing))

    results = {lid: check_lesson(src, src_by_id[lid]) for lid in only}
    bad = [results[lid]["report"] for lid in only if not results[lid]["report"]["available"]]
    if bad:
        print_report(bad)
        sys.exit("DỪNG LẠI – không thay đổi gì: các buổi trên chưa hợp lệ. Sửa học liệu rồi chạy lại.")

    # Danh sách buổi mới = danh sách trên website, thay các buổi được chọn bằng bản nguồn
    new_list, done = [], set()
    for e in old_list:
        lid = str(e.get("lesson_id") or "").strip()
        if lid in results:
            new_list.append(merge_display(src_by_id[lid], e))
            done.add(lid)
        else:
            new_list.append(e)
    for lid in only:
        if lid not in done:
            new_list.append(merge_display(src_by_id[lid], None))
    new_list.sort(key=number_key)

    # Báo cáo: giữ nguyên báo cáo của buổi khác, thay báo cáo của buổi được chọn
    reports = list(old_report["lessons"]) if isinstance(old_report, dict) and isinstance(old_report.get("lessons"), list) else []
    reports = [r for r in reports if not (isinstance(r, dict) and r.get("lesson_id") in results)]
    reports.extend(results[lid]["report"] for lid in only)
    order = {str(e.get("lesson_id")): i for i, e in enumerate(new_list)}
    reports.sort(key=lambda r: order.get(str(r.get("lesson_id")), 10 ** 6))

    rows = []
    for lid in only:
        rep = results[lid]["report"]
        old = old_by_id.get(lid)
        old_folder = str(old.get("folder") or "").strip() if old else ""
        if old_folder and old_folder != rep["folder"] and old_folder == os.path.basename(old_folder) \
                and os.path.isdir(os.path.join(dst, old_folder)):
            shutil.rmtree(os.path.join(dst, old_folder))  # thư mục cũ của CHÍNH buổi này (đổi tên)
        os.makedirs(os.path.join(dst, rep["folder"]), exist_ok=True)
        shutil.copyfile(results[lid]["de_path"], os.path.join(dst, rep["folder"], "de_bai.json"))
        rows.extend(results[lid]["answer_rows"])

    write_json(os.path.join(dst, LIST_NAME), new_list)
    write_json(os.path.join(dst, REPORT_NAME), {
        "generated_at": _dt.datetime.now().astimezone().isoformat(timespec="seconds"),
        "course_folder": course_dir_name,
        "note": "File sinh tự động bởi tools/dong_bo_hoc_lieu.py. Không chứa đáp án.",
        "lessons": reports,
    })
    write_csv(out_csv, rows)
    print("Khóa: %s – đã cập nhật %s (%d dòng đáp án). Các buổi khác giữ nguyên." % (course_dir_name, ", ".join(only), len(rows)))
    print_report([results[lid]["report"] for lid in only])
    print("Đã ghi: %s" % dst)
    print("File đáp án CHỈ gồm các buổi %s (nhập vào sheet đáp án của khóa, chế độ NỐI VÀO trang tính, "
          "sau khi xóa các dòng cũ của các buổi này nếu có): %s" % (", ".join(only), out_csv))


if __name__ == "__main__":
    main()
