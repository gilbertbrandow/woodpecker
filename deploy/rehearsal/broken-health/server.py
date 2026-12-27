from http.server import BaseHTTPRequestHandler, HTTPServer


class AlwaysFailing(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        self.send_response(500)
        self.end_headers()


HTTPServer(("0.0.0.0", 8000), AlwaysFailing).serve_forever()
