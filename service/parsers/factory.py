import os

from .strategy import DoclingParsingStrategy, LegacyTextParsingStrategy, PlainTextParsingStrategy


class TextParsingFactory:
    @staticmethod
    def create(provider=None):
        provider = (provider or os.getenv("TEXT_PARSER_PROVIDER", "docling")).lower()
        if provider == "docling":
            return DoclingParsingStrategy()
        if provider == "plain":
            return PlainTextParsingStrategy()
        if provider == "legacy":
            return LegacyTextParsingStrategy()
        raise ValueError(f"Unsupported text parser: {provider}")
