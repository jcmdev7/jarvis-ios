#!/usr/bin/env python3
"""
Serveur HTTP + WS Proxy pour JARVIS Web Client
- Sert les fichiers statiques sur port 8080
- Proxy WebSocket vers Jarvis principal (port 8085, path /ws/live/{user_id})
- Affiche l'IP locale pour accès iPhone/Mac
"""

import asyncio
import http.server
import socketserver
import websockets
import sys
import socket
from pathlib import Path
from urllib.parse import urlparse, parse_qs

WEB_DIR = Path(__file__).parent
JARVIS_API_HOST = '127.0.0.1'
JARVIS_API_PORT = 8085

def get_local_ip():
    """Détecte l'IP locale accessible depuis le LAN"""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            return s.getsockname()[0]
    except Exception:
        return "127.0.0.1"

LOCAL_IP = get_local_ip()

class SpaHandler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(WEB_DIR), **kwargs)

    def do_GET(self):
        # SPA routing: servir index.html pour toutes les routes non-fichiers
        path = self.translate_path(self.path)
        if not Path(path).exists() or Path(path).is_dir():
            self.path = '/index.html'
        return super().do_GET()

    def end_headers(self):
        self.send_header('Service-Worker-Allowed', '/')
        self.send_header('Cache-Control', 'no-cache, must-revalidate')
        self.send_header('Access-Control-Allow-Origin', '*')
        super().end_headers()

    def log_message(self, format, *args):
        sys.stderr.write(f"[HTTP] {self.address_string()} - {format % args}\n")


async def ws_proxy(websocket, path):
    """Proxy WebSocket vers Jarvis principal (ws://127.0.0.1:8085/ws/live/{user_id})"""
    # Extraire user_id depuis query string ou path
    # path format: "/?user_id=xxx" ou "/ws/live/xxx"
    parsed = urlparse(path)
    query = parse_qs(parsed.query)
    user_id = query.get('user_id', ['web-user'])[0]

    # Construire l'URI cible
    jarvis_uri = f"ws://{JARVIS_API_HOST}:{JARVIS_API_PORT}/ws/live/{user_id}"
    print(f"[WS Proxy] {websocket.remote_address} -> {jarvis_uri}")

    try:
        async with websockets.connect(
            jarvis_uri,
            ping_interval=20,
            ping_timeout=10,
            close_timeout=5
        ) as jarvis_ws:
            # Bidirectional relay
            async def client_to_jarvis():
                async for msg in websocket:
                    if isinstance(msg, bytes):
                        await jarvis_ws.send(msg)
                    else:
                        await jarvis_ws.send(msg)

            async def jarvis_to_client():
                async for msg in jarvis_ws:
                    if isinstance(msg, bytes):
                        await websocket.send(msg)
                    else:
                        await websocket.send(msg)

            await asyncio.gather(client_to_jarvis(), jarvis_to_client())
    except websockets.exceptions.InvalidStatusCode as e:
        print(f"[WS Proxy] Jarvis rejected: {e.status_code}")
        await websocket.close(1011, f"Jarvis error: {e.status_code}")
    except Exception as e:
        print(f"[WS Proxy] Error: {e}")
        await websocket.close(1011, str(e))


def start_http_server(port=8080):
    with socketserver.TCPServer(("", port), SpaHandler) as httpd:
        print(f"\n{'='*60}")
        print(f"[HTTP] Serving JARVIS Web on http://0.0.0.0:{port}")
        print(f"[HTTP] Web directory: {WEB_DIR}")
        print(f"{'='*60}")
        print(f"\n📱  ACCÈS DEPUIS IPHONE / MAC :")
        print(f"    http://{LOCAL_IP}:{port}")
        print(f"\n🔗  ACCÈS PUBLIC (si Caddy configuré) :")
        print(f"    https://jarvisjc.duckdns.org/web/")
        print(f"\n🎤  UTILISATION :")
        print(f"    1. Ouvrez l'URL ci-dessus dans Safari/Chrome")
        print(f"    2. Cliquez le bouton micro central (push-to-talk)")
        print(f"    3. Parlez : 'Jarvis, quelle heure est-il ?'")
        print(f"    4. Relâchez le bouton")
        print(f"{'='*60}\n")
        httpd.serve_forever()


async def start_ws_proxy(port=8081):
    print(f"[WS Proxy] Listening on ws://0.0.0.0:{port}/?user_id=...")
    async with websockets.serve(ws_proxy, "0.0.0.0", port):
        await asyncio.Future()  # Run forever


async def main():
    import threading

    # HTTP server dans thread séparé
    http_thread = threading.Thread(target=start_http_server, args=(8080,), daemon=True)
    http_thread.start()

    # WS proxy dans event loop principal
    await start_ws_proxy(8081)


if __name__ == '__main__':
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[Server] Shutdown")