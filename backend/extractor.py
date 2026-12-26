import sys
import os
import re
import json
import io

def clean_text(text: str) -> str:
    """Removes extra whitespace and normalizes text for LLM pipeline."""
    if not text:
        return ""
    text = re.sub(r'[ \t]+', ' ', text)
    text = re.sub(r'\n{3,}', '\n\n', text)
    return text.strip()

def _is_meaningful_page_text(page_text: str) -> bool:
    """Returns True only if the page has real selectable text beyond scanner watermarks."""
    if not page_text:
        return False
    stripped = re.sub(r'(?i)\b(scanned\s+by\s+camscanner|camscanner|page\s*\d+)\b', '', page_text)
    stripped = re.sub(r'[\s\d\W]+', '', stripped)
    return len(stripped) >= 35

def _score_ocr_result(result):
    """Returns (text, avg_confidence, composite_score) from RapidOCR output."""
    if not result:
        return "", 0.0, 0.0
    lines = []
    confs = []
    for item in result:
        if len(item) >= 3 and item[1]:
            lines.append(str(item[1]))
            try:
                confs.append(float(item[2]))
            except Exception:
                pass
        elif len(item) >= 2 and item[1]:
            lines.append(str(item[1]))
    text = "\n".join(lines).strip()
    avg_conf = (sum(confs) / len(confs)) if confs else 0.0
    meaningful_len = len(re.sub(r'\s+', '', text))
    # Composite score balances character yield and OCR confidence
    score = meaningful_len * (0.5 + avg_conf)
    return text, avg_conf, score

def _preprocess_low_contrast(img_bytes: bytes):
    """Creates a selectively enhanced copy of a grayscale image using Pillow without mutating original."""
    from PIL import Image, ImageOps, ImageEnhance, ImageStat
    img = Image.open(io.BytesIO(img_bytes)).convert('L')
    stddev = ImageStat.Stat(img).stddev[0]
    extrema = img.getextrema()
    dynamic_range = (extrema[1] - extrema[0]) if extrema else 255
    is_low_contrast = stddev < 48 or dynamic_range < 170

    enhanced = ImageOps.autocontrast(img, cutoff=1)
    enhanced = ImageEnhance.Contrast(enhanced).enhance(1.25)
    enhanced = ImageEnhance.Sharpness(enhanced).enhance(1.3)
    buf = io.BytesIO()
    enhanced.save(buf, format='PNG')
    return buf.getvalue(), is_low_contrast

def _emit_progress(current: int, total: int):
    print(f"OCR_PROGRESS:{json.dumps({'current': current, 'total': total, 'stage': 'ocr'})}", file=sys.stderr, flush=True)

def extract_pdf(file_path: str, stream_pages: bool = False) -> str:
    """Uses PyMuPDF (fitz) per-page with selective Pillow preprocessing + RapidOCR fallback."""
    all_pages = []
    ocr_engine = None
    use_preproc = os.environ.get('ENABLE_OCR_PREPROCESSING', 'true').lower() != 'false'

    try:
        import fitz
        doc = fitz.open(file_path)
        total_pages = len(doc)

        for idx, page in enumerate(doc, start=1):
            page_text = page.get_text() or ""
            if _is_meaningful_page_text(page_text):
                block = f"[Page {idx}]\n{clean_text(page_text)}"
                all_pages.append(block)
                if stream_pages:
                    print(block + "\n", flush=True)
                continue

            # Scanned / handwritten / CamScanner-watermarked page
            _emit_progress(idx, total_pages)
            try:
                if ocr_engine is None:
                    from rapidocr_onnxruntime import RapidOCR
                    ocr_engine = RapidOCR()

                pix = page.get_pixmap(dpi=160, colorspace=fitz.csGRAY)
                orig_bytes = pix.tobytes("png")
                orig_res, _ = ocr_engine(orig_bytes)
                orig_text, orig_conf, orig_score = _score_ocr_result(orig_res)

                chosen_text = orig_text
                if use_preproc:
                    try:
                        prep_bytes, is_low_contrast = _preprocess_low_contrast(orig_bytes)
                        # Only run second OCR pass on genuinely low-contrast or nearly-empty pages
                        if is_low_contrast or len(orig_text) < 40:
                            prep_res, _ = ocr_engine(prep_bytes)
                            prep_text, prep_conf, prep_score = _score_ocr_result(prep_res)
                            if prep_score > orig_score * 1.03:
                                chosen_text = prep_text
                    except Exception as pre_err:
                        print(f"Preprocessing skipped on page {idx}: {pre_err}", file=sys.stderr)

                if chosen_text.strip():
                    block = f"[Page {idx}]\n{clean_text(chosen_text)}"
                    all_pages.append(block)
                    if stream_pages:
                        print(block + "\n", flush=True)
            except Exception as ocr_err:
                print(f"RapidOCR failed on page {idx}: {ocr_err}", file=sys.stderr)

        doc.close()
    except Exception as e:
        print(f"PyMuPDF failed: {e}", file=sys.stderr)

    if all_pages:
        return "\n\n".join(all_pages)

    # Fallback to pdfplumber if PyMuPDF failed completely
    try:
        import pdfplumber
        text = ""
        with pdfplumber.open(file_path) as pdf:
            for idx, page in enumerate(pdf.pages, start=1):
                page_text = page.extract_text()
                if page_text and page_text.strip():
                    text += f"\n[Page {idx}]\n{page_text}\n"
        return clean_text(text)
    except Exception as e:
        print(f"pdfplumber failed: {e}", file=sys.stderr)
        return ""

def extract_docx(file_path: str) -> str:
    try:
        import docx
        doc = docx.Document(file_path)
        return "\n".join([para.text for para in doc.paragraphs if para.text])
    except Exception as e:
        print(f"python-docx failed: {e}", file=sys.stderr)
        return ""

def extract_shape_text(shape):
    text = ""
    try:
        if hasattr(shape, "text") and shape.text:
            text += shape.text + "\n"
        if hasattr(shape, "has_table") and shape.has_table:
            for row in shape.table.rows:
                for cell in row.cells:
                    if hasattr(cell, "text") and cell.text:
                        text += cell.text + " "
                text += "\n"
        if hasattr(shape, "shapes"):
            for s in shape.shapes:
                text += extract_shape_text(s)
    except Exception:
        pass
    return text

def extract_pptx(file_path: str) -> str:
    text = ""
    try:
        from pptx import Presentation
        prs = Presentation(file_path)
        for idx, slide in enumerate(prs.slides, start=1):
            slide_text = ""
            for shape in slide.shapes:
                slide_text += extract_shape_text(shape)
            if slide_text.strip():
                text += f"\n[Slide {idx}]\n{slide_text}\n"
    except Exception as e:
        print(f"python-pptx failed: {e}", file=sys.stderr)
    return text

def extract_image(file_path: str) -> str:
    """Uses RapidOCR on original image and selectively compares with Pillow-enhanced copy."""
    try:
        from rapidocr_onnxruntime import RapidOCR
        ocr = RapidOCR()
        with open(file_path, 'rb') as f:
            orig_bytes = f.read()
        orig_res, _ = ocr(orig_bytes)
        orig_text, orig_conf, orig_score = _score_ocr_result(orig_res)
        if orig_conf < 0.78 or len(orig_text) < 80:
            try:
                prep_bytes, _ = _preprocess_low_contrast(orig_bytes)
                prep_res, _ = ocr(prep_bytes)
                prep_text, _, prep_score = _score_ocr_result(prep_res)
                if prep_score > orig_score * 1.03:
                    return prep_text
            except Exception:
                pass
        return orig_text
    except Exception as e:
        print(f"RapidOCR image extraction failed: {e}", file=sys.stderr)
    return ""

def extract_text(file_path: str, stream_pages: bool = False) -> str:
    if not os.path.exists(file_path):
        print(f"File not found: {file_path}", file=sys.stderr)
        return ""

    _, ext = os.path.splitext(file_path.lower())

    if ext == '.pdf':
        return extract_pdf(file_path, stream_pages=stream_pages)
    elif ext == '.docx':
        text = extract_docx(file_path)
    elif ext == '.pptx':
        text = extract_pptx(file_path)
    elif ext in ['.png', '.jpg', '.jpeg', '.webp', '.bmp']:
        text = extract_image(file_path)
    else:
        with open(file_path, 'r', encoding='utf-8', errors='ignore') as f:
            text = f.read()

    cleaned = clean_text(text)
    if stream_pages and cleaned:
        print(cleaned, flush=True)
    return cleaned

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python extractor.py <file_path> [--stream]", file=sys.stderr)
        sys.exit(1)

    file_path = sys.argv[1]
    stream = '--stream' in sys.argv[2:]
    extracted = extract_text(file_path, stream_pages=stream)
    if not stream:
        print(extracted)
