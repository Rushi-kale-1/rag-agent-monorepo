import unittest
from unittest.mock import patch

import requests
from fastapi import HTTPException

from service.models.api import test_model_connection


class ModelConnectionTests(unittest.TestCase):
    @patch("service.chat.engine.requests.post")
    def test_success_uses_chat_adapter(self, post):
        response = post.return_value.__enter__.return_value
        response.status_code = 200
        response.json.return_value = {"choices": [{"message": {"content": "OK"}}]}
        result = test_model_connection({"provider": "gemini", "model": "gemini-2.5-flash"}, "secret")
        self.assertIn("successful", result["message"])
        self.assertEqual(post.call_args.args[0], "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions")
        self.assertEqual(post.call_args.kwargs["headers"]["Authorization"], "Bearer secret")
        self.assertFalse(post.call_args.kwargs["allow_redirects"])

    @patch("service.chat.engine.requests.post")
    def test_auth_error_is_sanitized(self, post):
        response = post.return_value.__enter__.return_value
        response.status_code = 401
        response.raise_for_status.side_effect = requests.HTTPError("secret", response=response)
        with self.assertRaises(HTTPException) as caught:
            test_model_connection({"provider": "gemini", "model": "example"}, "secret")
        self.assertEqual(caught.exception.status_code, 400)
        self.assertNotIn("secret", caught.exception.detail)


if __name__ == "__main__":
    unittest.main()
