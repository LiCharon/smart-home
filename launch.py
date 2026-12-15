import os
import secrets
from pathlib import Path
import uvicorn

if __name__ == '__main__':
    os.chdir(Path(__file__).resolve().parent)
    if not Path('frontend/dist/index.html').exists():
        raise SystemExit('Build frontend first.')
    if not os.getenv('HOME_PASSWORD'):
        os.environ['HOME_PASSWORD']=secrets.token_urlsafe(9)
        print('Local session password:',os.environ['HOME_PASSWORD'],flush=True)
    port=int(os.getenv('HOME_PORT','8765'))
    print(f'http://127.0.0.1:{port}/',flush=True)
    uvicorn.run('backend.app.main:app',host=os.getenv('HOME_BIND','127.0.0.1'),port=port,access_log=False)
