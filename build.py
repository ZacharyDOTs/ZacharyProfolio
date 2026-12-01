#!/usr/bin/env python3
"""掃描 projects/ 底下的資料夾，產生 projects.json（網頁靠它顯示作品）。

資料夾命名：  [排序數字-]標題[__類別]
  例：01-台北馬拉松__運動賽事
      02-品牌形象片__影片製作
      03-蔡司機台課程紀錄            ← 類別可省略
- 排序數字（可省略）決定順序；標題與類別用兩個底線 __ 分開
- 主打區：數字最小的動態作品 = 右側大橫幅，數字最小的平面作品 = 左側直式；其餘作品排在下方
- 資料夾內有影片 (mp4/m4v/webm/mov) → 動態作品，取排序第一支影片
  - youtube.txt（選填）：第一行貼 YouTube 或 Vimeo 連結，網頁會改用它播放高畫質版本
  - cover.jpg（選填）：自訂影片封面；沒有的話自動擷取影片畫面（需要 ffmpeg）
- 沒有影片、只有圖片 → 平面作品，資料夾內所有照片歸進這個案子，第一張當封面
  - 想指定封面：把那張檔名取成 cover.jpg，或讓它排在第一個
- info.txt（選填）：案子的文字說明，第一行可寫「日期 / 地點」之類的短資訊，空一行後寫內文
- 資料夾名稱開頭是 _ 或 . 的會被略過（可當草稿匣）

有安裝 Pillow 時會另外產生縮圖到 _thumbs/（網頁讀取快很多）；
沒裝也能跑，網頁會直接使用原圖。GitHub 自動部署時兩者都會裝好。
"""
import hashlib
import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
PROJECTS = ROOT / "projects"
THUMBS = ROOT / "_thumbs"
IMG = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"}
VID = {".mp4", ".m4v", ".webm", ".mov"}
NAME = re.compile(r"^(?:(\d+)[\s._-]+)?(.*?)(?:\s*__\s*(.*))?$")
THUMB_EDGE = 1200  # 縮圖長邊

try:
    from PIL import Image, ImageOps
except ImportError:  # 沒裝 Pillow：照常產生 projects.json，只是不做縮圖
    Image = None

FFMPEG = shutil.which("ffmpeg")
FFPROBE = shutil.which("ffprobe")


def natural(s):
    return [int(t) if t.isdigit() else t.lower() for t in re.split(r"(\d+)", s)]


def rel(f):
    return f.relative_to(ROOT).as_posix()


def read_link(folder):
    for fname in ("youtube.txt", "youtube.url", "vimeo.txt", "link.txt"):
        f = folder / fname
        if not f.is_file():
            continue
        for line in f.read_text(encoding="utf-8-sig", errors="ignore").splitlines():
            line = line.strip()
            if line.upper().startswith("URL="):
                line = line[4:].strip()
            if line.lower().startswith(("http://", "https://")):
                return line
    return ""


def read_info(folder):
    f = folder / "info.txt"
    if not f.is_file():
        return "", ""
    text = f.read_text(encoding="utf-8-sig", errors="ignore").strip()
    if not text:
        return "", ""
    parts = re.split(r"\n\s*\n", text, maxsplit=1)
    if len(parts) == 2:
        return parts[0].strip(), parts[1].strip()
    lines = text.splitlines()
    if len(lines) == 1 and len(lines[0]) <= 40:
        return lines[0].strip(), ""
    return "", text


def thumb_name(src):
    h = hashlib.sha1(rel(src).encode("utf-8")).hexdigest()[:12]
    return THUMBS / f"{h}.jpg"


def image_entry(f):
    """回傳 {src, w, h, thumb}；沒有 Pillow 時只有 src。"""
    e = {"src": rel(f)}
    if Image is None:
        return e
    try:
        with Image.open(f) as im:
            im = ImageOps.exif_transpose(im)
            e["w"], e["h"] = im.size
            out = thumb_name(f)
            if not out.exists() or out.stat().st_mtime < f.stat().st_mtime:
                t = im.convert("RGB")
                t.thumbnail((THUMB_EDGE, THUMB_EDGE), Image.LANCZOS)
                THUMBS.mkdir(exist_ok=True)
                t.save(out, "JPEG", quality=82, optimize=True, progressive=True)
            e["thumb"] = rel(out)
    except Exception as err:  # 壞檔不影響整體
        print(f"提示：{rel(f)} 無法讀取（{err}），改用原圖")
    return e


def probe_video(f):
    if not FFPROBE:
        return {}
    try:
        out = subprocess.run(
            [FFPROBE, "-v", "error", "-select_streams", "v:0",
             "-show_entries", "stream=width,height,codec_name:stream_side_data=rotation:stream_tags=rotate",
             "-of", "json", str(f)],
            capture_output=True, text=True, timeout=60,
        ).stdout
        s = json.loads(out)["streams"][0]
        w, h = s.get("width"), s.get("height")
        rot = s.get("tags", {}).get("rotate") or next((d.get("rotation") for d in s.get("side_data_list", []) if "rotation" in d), 0)
        if abs(int(float(rot or 0))) in (90, 270):
            w, h = h, w
        return {"w": w, "h": h, "codec": s.get("codec_name", "")}
    except Exception:
        return {}


def video_poster(f):
    if not FFMPEG:
        return ""
    out = THUMBS / (thumb_name(f).stem + "_poster.jpg")
    if not out.exists() or out.stat().st_mtime < f.stat().st_mtime:
        THUMBS.mkdir(exist_ok=True)
        r = subprocess.run(
            [FFMPEG, "-y", "-v", "error", "-ss", "1", "-i", str(f), "-frames:v", "1",
             "-vf", f"scale='if(gt(iw,ih),min({THUMB_EDGE*2},iw),-2)':'if(gt(iw,ih),-2,min({THUMB_EDGE*2},ih))'",
             "-q:v", "3", str(out)],
            capture_output=True, timeout=120,
        )
        if r.returncode != 0 or not out.exists():
            return ""
    return rel(out)


def main():
    items = []
    if not PROJECTS.is_dir():
        print("找不到 projects/ 資料夾", file=sys.stderr)
    else:
        folders = sorted(
            (d for d in PROJECTS.iterdir() if d.is_dir() and not d.name.startswith((".", "_"))),
            key=lambda d: natural(d.name),
        )
        for d in folders:
            m = NAME.match(d.name)
            title = (m.group(2) or d.name).strip()
            category = (m.group(3) or "").strip()
            files = sorted((f for f in d.iterdir() if f.is_file() and not f.name.startswith(".")), key=lambda f: natural(f.name))
            vids = [f for f in files if f.suffix.lower() in VID]
            imgs = [f for f in files if f.suffix.lower() in IMG]
            covers = [f for f in imgs if f.stem.lower() == "cover"]
            meta, desc = read_info(d)
            base = {"id": re.sub(r"[^\w-]+", "-", d.name).strip("-").lower() or f"p{len(items)+1}",
                    "title": title, "category": category}
            if meta:
                base["meta"] = meta
            if desc:
                base["description"] = desc

            if vids:
                v = vids[0]
                item = {**base, "type": "video", "video": rel(v), "youtube": read_link(d)}
                info = probe_video(v)
                if info.get("w"):
                    item["w"], item["h"] = info["w"], info["h"]
                if info.get("codec") == "hevc":
                    print(f"注意：{rel(v)} 是 HEVC (H.265) 編碼，部分瀏覽器（例如 Firefox、部分 Windows Chrome）無法播放，建議改輸出 H.264")
                if covers:
                    item["poster"] = image_entry(covers[0]).get("thumb") or rel(covers[0])
                else:
                    p = video_poster(v)
                    if p:
                        item["poster"] = p
                items.append(item)
                if len(vids) > 1:
                    print(f"提示：{d.name} 有多支影片，只使用第一支：{v.name}")
            elif imgs:
                ordered = covers + [f for f in imgs if f not in covers]
                items.append({**base, "type": "photo", "images": [image_entry(f) for f in ordered]})
            else:
                print(f"略過：{d.name}（沒有圖片或影片）")

    (ROOT / "projects.json").write_text(json.dumps({"projects": items}, ensure_ascii=False, indent=2), encoding="utf-8")
    v = sum(1 for i in items if i["type"] == "video")
    extra = "" if Image else "（未安裝 Pillow，沒有產生縮圖：pip install pillow）"
    print(f"完成：{len(items)} 個作品（動態 {v}、平面 {len(items) - v}）→ projects.json{extra}")


if __name__ == "__main__":
    main()
