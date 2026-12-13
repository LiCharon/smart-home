# 智能家居系统

**第一次接手**　[栖居项目导读](docs/public/了解栖居.md) 介绍技术选型、五层架构、代码入口和规则取舍。手里已有 E1 新版源码包时，直接按下方 Windows 步骤启动。全屋有人判断和高湿除湿的验证步骤见[用户手册](docs/public/用户手册.md)。

**第 13 周组员试用**　[试用清单与演示步骤](docs/public/week13.md) · [下载本周 ZIP](https://github.com/LiCharon/smart-home/archive/refs/heads/feature/week13-demo.zip)

复现第 13 周版本时使用 `feature/week13-demo` 分支。解压后双击 `start.bat`。首次演示从空白画布开始，依次建图、布放、控制和查询状态。需要浏览完整户型时，按清单另开一套演示库。

栖居是一个单家庭课程演示系统。用二维画布编辑户型，切换到三维查看同一套家具与模拟设备。支持设备历史、场景执行和根据环境读数自动调节。

## 在 Windows 启动

1. 准备 Python、Node.js 和 npm。开发机使用 Python 3.14、Node.js 24 和 Edge。首次安装需要联网。
2. 在项目根目录双击 `start.bat`。脚本在项目内创建 Python 虚拟环境，安装依赖，构建前端并启动服务。保持窗口打开。
3. 访问 [本机工作台](http://127.0.0.1:8765/)，输入窗口中 Local session password 后面的口令。默认每次启动会重新生成口令，已有登录会话最长保留 12 小时。
4. 初次进入时直接画墙，或点击“载入演示家庭”。演示数据只允许装入从未保存过的库。用 Ctrl+C 停止服务。

需要另一个空白环境时，在新的 PowerShell 窗口中执行以下命令，选一个未使用的数据库文件名。不同实例请使用独立浏览器配置或 InPrivate 窗口，避免登录 Cookie 相互覆盖。

```powershell
$env:HOME_DB = 'runtime/blank.sqlite'
$env:HOME_PORT = '8766'
.\start.bat
```

默认文件为 `runtime/home.sqlite`。启动脚本默认启用演示数据和故障模拟，可设 `HOME_DEMO=0` 隐藏。仅限本机教学使用，勿直接开放公网。

## 复现和检查

先运行一次启动脚本。前两组测试使用项目依赖，浏览器测试另需在执行 python 的环境中提供 Playwright 和本机 Edge。测试会使用临时数据库。

```powershell
backend/.venv/Scripts/python -m pytest -q backend/tests
npm --prefix frontend test
npm --prefix frontend run build
python tests/browser.py
python tests/studio.py
python tests/dashboard.py
python tests/controls.py
python tests/scenes.py
python tests/inventory.py
```

前端开发可在服务运行时执行 `npm --prefix frontend run dev`，访问 5186 端口。生产构建由后端直接提供。还有 `sh start.sh` 和 `docker compose up --build` 两个备用入口，实测范围见测试报告。

[使用与演示](docs/public/用户手册.md) · [测试报告](docs/public/测试报告.md)

## 首次演示目标

1. 在空白平面图上画墙，摆放家具和一盏灯。
2. 保存并刷新，检查位置和设备绑定是否保留。
3. 点击开灯，等待模拟设备确认，再显示状态和更新时间。

## 小组协作

- 从 `main` 创建 `feature/<模块>` 分支，每次提交只处理一件事。
- 提交使用 `feat`、`fix`、`docs`、`refactor` 或 `test` 前缀。
- 发起合并请求时写明验证步骤和结果，经过另一位成员评审再合并。
- 每周至少完成一次代码互评、合并和联调，保留记录。首个可运行版本交付后保持主分支可运行。
- 请勿上传个人信息、课程原始资料、密钥或本地数据库。
