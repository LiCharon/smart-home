"""Optional local demo launcher. Run after the normal frontend build."""
import argparse
import asyncio
import getpass
import os
from pathlib import Path
import runpy
import sys


def check_model():
    from backend.app.language.intents import Device, Intent
    from backend.app.language.provider import model_intent

    device = Device('demo', 'example', '客厅', 'living', '客厅灯', 'lamp')
    expected = Intent(room='客厅', device='demo', action='power', parameter=True)
    rules = {'lamp': {'power': False, 'brightness': [1, 100, 80], 'colorTemp': [2700, 6500, 3600]}}
    reply = asyncio.run(model_intent('打开客厅灯', [device], rules))
    if reply != expected or type(reply.parameter) is not bool:
        raise SystemExit('模型验证未通过。请检查网络、新密钥、可用余额与模型名，或使用 --local。')
    print('DeepSeek 模型验证成功。未连接家庭数据库，未发出设备指令。')


def main():
    parser = argparse.ArgumentParser(description='E3 语句控制独立演示库')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--local', action='store_true', help='强制离线，不读取密钥')
    mode.add_argument('--check', action='store_true', help='发送一次合成样例验证模型后退出')
    parser.add_argument('--port', type=int, default=8773)
    args = parser.parse_args()
    if not 1 <= args.port <= 65535:
        parser.error('端口应为 1 到 65535')
    root = Path(__file__).resolve().parent
    os.chdir(root)
    if not args.check and not (root/'frontend/dist/index.html').is_file():
        raise SystemExit('请先执行 npm --prefix frontend run build 或使用 start.bat 完成首次构建。')
    # This convenience launcher only sends to the official DeepSeek endpoint.
    for key in ('HOME_LLM_URL', 'HOME_LLM_API_KEY', 'HOME_LLM_MODEL'):
        os.environ.pop(key, None)
    if args.local:
        os.environ.pop('DEEPSEEK_API_KEY', None)
    elif not os.getenv('DEEPSEEK_API_KEY', '').strip():
        if not sys.stdin.isatty():
            raise SystemExit('请在交互终端内运行，或指定 --local。')
        key = getpass.getpass('输入新的 DeepSeek API Key（不显示，直接回车使用本地规则）：').strip()
        if key:
            os.environ['DEEPSEEK_API_KEY'] = key
    configured = bool(os.getenv('DEEPSEEK_API_KEY', '').strip())
    if args.check:
        if not configured:
            raise SystemExit('没有提供密钥，未发起请求。')
        check_model()
        return
    os.environ.update(HOME_BIND='127.0.0.1', HOME_DEMO='1', HOME_DB='runtime/e3-demo.sqlite',
                      HOME_PORT=str(args.port))
    print('模型已配置，失败时使用本地规则。' if configured else '仅使用本地规则。')
    print('演示账号文件：runtime/e3-demo.initial-accounts.json')
    runpy.run_path(str(root/'launch.py'), run_name='__main__')


if __name__ == '__main__':
    main()
