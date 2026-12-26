# 智能家居系统

**第一次接手**　[智能家居系统项目导读](docs/public/了解智能家居系统.md) 介绍技术选型、五层架构、代码入口和规则取舍。协作开发请先同步 [main 分支](https://github.com/LiCharon/smart-home/tree/main)，再按下方 Windows 步骤启动。全屋有人判断和高湿除湿的验证步骤见[用户手册](docs/public/用户手册.md)。

**[下载 main 最新源码](https://github.com/LiCharon/smart-home/archive/refs/heads/main.zip)** · 默认演示为 45 件物品、17 台设备，含可编辑的“洗浴模式”。

智能家居系统用于单家庭场景的课程演示。用二维画布编辑户型，切换到三维查看同一套家具与模拟设备。支持设备历史、场景执行和根据环境读数自动调节。

## 在 Windows 启动

1. 准备 Python、Node.js 和 npm。开发机使用 Python 3.14、Node.js 24 和 Edge。首次安装需要联网。
2. 在项目根目录双击 `start.bat`。脚本在项目内创建 Python 虚拟环境，安装依赖，构建前端并启动服务。保持窗口打开。
3. 访问 [本机工作台](http://127.0.0.1:8765/)，从 `runtime/home.initial-accounts.json` 查看初始账号和密码。初始化时会创建 `admin`（管理员）、`member`（普通成员）和 `guest`（访客）。账号随数据库保存，已有登录会话最长保留 12 小时。
4. 初次进入时直接画墙，或点击“载入演示家庭”。管理员点击后会载入[两室一厅一厨一卫](model/两室一厅一厨一卫.json)，共 45 件物品、17 台绑定设备。进入“场景与环境”，在“洗浴模式”旁点击“执行场景”即可查看 5 步回执。保存过的家庭会保留原布局。用 Ctrl+C 停止服务。

**更新后仍显示旧户型？** 已保存的户型不会被覆盖，也不会自动添加卫浴设备或洗浴模式。首次启动会升级数据库结构，保留现有家庭。要试用新户型，在新的 PowerShell 窗口中执行以下命令，选一个未使用的数据库文件名。不同实例请使用独立浏览器配置或 InPrivate 窗口，避免登录 Cookie 相互覆盖。

```powershell
$env:HOME_DB = 'runtime/demo45.sqlite'
$env:HOME_PORT = '8766'
.\start.bat
```

浏览器打开 [新实例](http://127.0.0.1:8766/)，用 `runtime/demo45.initial-accounts.json` 中的管理员账号登录，点击“载入演示家庭”。

默认文件为 `runtime/home.sqlite`。启动脚本默认启用演示数据和故障模拟，可设 `HOME_DEMO=0` 隐藏。仅限本机教学使用，勿直接开放公网。

自定义数据库的初始账号 JSON 位于数据库同目录，例如 `demo45.initial-accounts.json`。该文件记录初始密码。之后在“成员管理”重置的密码以数据库为准。

已有 E1 布局时，可在旧服务关闭后把 SQLite 文件复制到新项目，或用 `HOME_DB` 指向已有文件的副本。启动会保留布局与历史并清除共享口令会话。管理员在“成员管理”维护独立账号，在“家庭配置”编辑模板名称、默认尺寸和已有场景参数。

## 访客授权与操作记录

管理员打开“成员管理”，在访客账号下点“设备授权”。新建访客时默认勾选普通访客 24 小时，按创建时已布放的设备授权。预置的 guest、升级前的访客、空户型中创建的访客都需要管理员明确授权。管理员可随时收回授权，离家期间访客只读。

在“操作记录”中，管理员查看家庭记录，普通成员查看自己的记录。新版启动时自动升级到数据库版本 6，旧记录保留原有接口结果。演示前可在服务关闭时复制原数据库备份。详见[用户手册](docs/public/用户手册.md)。

## 入户门和电力总闸

登录后打开「门锁与总闸」。管理员和普通成员可以用入户门密码开门、关门并上锁，电力总闸由管理员操作。两个 8 位操作密码分别在数据库同目录下的 `home.entry-door.password.json` 和 `home.main-breaker.password.json`，使用其他数据库时文件名会跟随数据库名称。两份 JSON 保存在本机。

断电期间模拟设备离线，设备命令和场景暂停受理。恢复供电后设备恢复断电前的设置。正在执行设备命令或场景时，页面会提示稍后再断电。当前户型的入户门开合会显示在三维视图。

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
python tests/members.py
```

前端开发可在服务运行时执行 `npm --prefix frontend run dev`，访问 5186 端口。生产构建由后端直接提供。还有 `sh start.sh` 和 `docker compose up --build` 两个备用入口，实测范围见测试报告。

[使用与演示](docs/public/用户手册.md) · [测试报告](docs/public/测试报告.md)

## 首次演示目标

1. 在空白平面图上画墙，摆放家具和一盏灯。
2. 保存并刷新，检查位置和设备绑定是否保留。
3. 点击开灯，等待模拟设备确认，再显示状态和更新时间。

## 历史版本

如需复现第 13 周的 17 件练习户型，查看[当周试用清单](docs/public/week13.md)。

## 小组协作

- 从 `main` 创建 `feature/<模块>` 分支，每次提交只处理一件事。
- 提交使用 `feat`、`fix`、`docs`、`refactor` 或 `test` 前缀。
- 发起合并请求时写明验证步骤和结果。
- 每周至少完成一次代码互评、合并和联调，保留记录。首个可运行版本交付后保持主分支可运行。
- 请勿上传个人信息、课程原始资料、密钥或本地数据库。
