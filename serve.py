#!/usr/bin/env python3
"""math-graph 服务器:静态服务 + 运行日志落盘(默认开启)

用法:
    python3 serve.py [端口]      # 默认 8777

- 静态服务本仓库目录(等效 python3 -m http.server,但额外提供日志接收)
- App 前端会自动把运行日志(模型请求端点/耗时/状态码/响应摘录/页面异常)
  POST 到 /__log,本服务追加写入 logs/runtime.log
- 双击 file:// 打开 app/index.html 时浏览器无法写文件,此时不产生日志文件
"""
import datetime
import http.server
import os
import socketserver
import sys

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8777
ROOT = os.path.dirname(os.path.abspath(__file__))
LOG = os.path.join(ROOT, 'logs', 'runtime.log')
os.makedirs(os.path.dirname(LOG), exist_ok=True)


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def do_POST(self):
        if self.path.split('?')[0] != '/__log':
            self.send_error(404)
            return
        try:
            n = int(self.headers.get('Content-Length') or 0)
            body = self.rfile.read(n).decode('utf-8', 'replace')
            ts = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            sep = '\n── %s · %s ──\n' % (ts, self.client_address[0])
            with open(LOG, 'a', encoding='utf-8') as f:
                f.write(sep + (body if body.endswith('\n') else body + '\n'))
            self.send_response(204)
            self.end_headers()
        except Exception:
            try:
                self.send_error(500)
            except Exception:
                pass

    def log_message(self, *args):
        pass  # 静默访问日志,只留 runtime.log


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


if __name__ == '__main__':
    with Server(('127.0.0.1', PORT), Handler) as srv:
        print('math-graph  http://127.0.0.1:%d/   运行日志 → %s' % (PORT, LOG), flush=True)
        srv.serve_forever()
