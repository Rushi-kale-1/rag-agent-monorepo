from abc import ABC, abstractmethod
from io import BytesIO
from pathlib import Path
from threading import Lock
from zipfile import ZipFile


class TextParsingStrategy(ABC):
    @abstractmethod
    def parse(self, data: bytes, filename: str) -> str:
        """Convert a document into text suitable for chunking."""


class PlainTextParsingStrategy(TextParsingStrategy):
    def parse(self, data, filename):
        if Path(filename).suffix.lower() not in (".txt", ".md"):
            raise ValueError("Plain text parser supports TXT and Markdown")
        return data.decode("utf-8-sig")


class DoclingParsingStrategy(TextParsingStrategy):
    def __init__(self):
        self._converter = None
        self._lock = Lock()

    def parse(self, data, filename):
        suffix = Path(filename).suffix.lower()
        if suffix == ".txt":
            return PlainTextParsingStrategy().parse(data, filename)
        if suffix not in (".pdf", ".docx", ".md"):
            raise ValueError("Unsupported file type")
        if suffix == ".docx":
            with ZipFile(BytesIO(data)) as archive:
                if sum(item.file_size for item in archive.infolist()) > 256 * 1024**2:
                    raise ValueError("Expanded document too large")
        from docling.datamodel.base_models import ConversionStatus, DocumentStream, InputFormat
        from docling.document_converter import DocumentConverter

        # Docling caches its conversion pipelines; serialize access across workers.
        with self._lock:
            if self._converter is None:
                self._converter = DocumentConverter(allowed_formats=[InputFormat.PDF, InputFormat.DOCX, InputFormat.MD])
            result = self._converter.convert(
                DocumentStream(name=Path(filename).name, stream=BytesIO(data)),
                max_file_size=100 * 1024**2,
            )
            if result.status != ConversionStatus.SUCCESS:
                raise ValueError(f"Docling conversion incomplete: {result.status}")
            return result.document.export_to_markdown()


class LegacyTextParsingStrategy(TextParsingStrategy):
    def parse(self, data, filename):
        from docx import Document
        from pypdf import PdfReader
        suffix = Path(filename).suffix.lower()
        if suffix == ".pdf":
            return "\n".join(
                page.extract_text() or "" for page in PdfReader(BytesIO(data)).pages
            )
        if suffix == ".docx":
            with ZipFile(BytesIO(data)) as archive:
                if sum(item.file_size for item in archive.infolist()) > 256 * 1024**2:
                    raise ValueError("Expanded document too large")
            document = Document(BytesIO(data))
            lines = [p.text for p in document.paragraphs]
            for table in document.tables:
                lines.extend(
                    " ".join(cell.text for cell in row.cells) for row in table.rows
                )
            return "\n".join(lines)
        if suffix in (".txt", ".md"):
            return data.decode("utf-8-sig")
        raise ValueError("Unsupported file type")
