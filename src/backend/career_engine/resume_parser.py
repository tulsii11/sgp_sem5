import os

try:
    from pypdf import PdfReader
except ImportError:
    PdfReader = None

try:
    from docx import Document
except ImportError:
    Document = None


def extract_text_from_pdf(pdf_path: str):
    """Extract plain text from a PDF file."""
    if not os.path.exists(pdf_path):
        return None

    if PdfReader is None:
        raise ImportError("pypdf is not installed. Please install it using 'pip install pypdf'")

    try:
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            extracted = page.extract_text()
            if extracted:
                text += extracted + "\n"
        return text
    except Exception as e:
        print(f"Error parsing PDF: {e}")
        return None


def extract_text_from_docx(docx_path: str):
    """Extract plain text from a DOCX file (paragraphs and tables)."""
    if not os.path.exists(docx_path):
        return None

    if Document is None:
        raise ImportError("python-docx is not installed. Please install it using 'pip install python-docx'")

    try:
        doc = Document(docx_path)
        parts = [p.text for p in doc.paragraphs if p.text.strip()]
        for table in doc.tables:
            for row in table.rows:
                row_text = " ".join(cell.text.strip() for cell in row.cells if cell.text.strip())
                if row_text:
                    parts.append(row_text)
        return "\n".join(parts)
    except Exception as e:
        print(f"Error parsing DOCX: {e}")
        return None


def extract_text_from_resume(file_path: str):
    """Extract text from a supported resume file (.pdf or .docx)."""
    ext = os.path.splitext(file_path)[1].lower()
    if ext == ".pdf":
        return extract_text_from_pdf(file_path)
    if ext == ".docx":
        return extract_text_from_docx(file_path)
    raise ValueError(f"Unsupported file extension: {ext}")
