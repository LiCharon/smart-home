# 智能家居系统 · 第 13 周组员试用清单

这周先跑通 **建图 → 布家具 → 控制设备 → 看状态**。每个人在自己电脑上试一遍，反馈第一次卡住的地方。设备由程序模拟，不用准备硬件或云账号。

**[直接下载本周 ZIP](https://github.com/LiCharon/smart-home/archive/refs/heads/feature/week13-demo.zip)**　·　[查看本周代码](https://github.com/LiCharon/smart-home/tree/feature/week13-demo)　·　[使用手册](用户手册.md)　·　[测试报告](测试报告.md)

## 先跑起来

1. Windows 上准备 Python 和 Node.js（含 npm），浏览器用 Edge。开发机使用 Python 3.14、Node.js 24。首次安装依赖需要联网。
2. 把 ZIP 完整解压到新文件夹。找到和 `frontend`、`backend` 同级的 `start.bat`，双击，保持窗口打开。下载时认准 `feature/week13-demo`，这是历史练习版。要使用 42 件物品的新户型，请切换到 [main](https://github.com/LiCharon/smart-home/tree/main) 并按当前 README 启动。
3. 看到服务启动完成后打开 [本机智能家居系统](http://127.0.0.1:8765/)，输入自己窗口中 `Local session password` 后面的家庭口令。口令每次默认重新生成，截图前请遮住。
4. 想用 Git 的同学可用下面的命令代替下载和解压。仅试用无需 Git。

```powershell
git clone --branch feature/week13-demo --single-branch https://github.com/LiCharon/smart-home.git smart-home-week13
Set-Location -LiteralPath .\smart-home-week13
.\start.bat
```

## 必试路线 · 从空白开始

| 勾选 | 怎么操作 | 看到什么算通过 |
| --- | --- | --- |
| □ 建图 | 新库登录后先点“画墙”，依次点四个角，再点回起点，按 Esc | 墙线闭合，显示面积。4 m × 3 m 的矩形应为 12 m² |
| □ 布放 | 点“家具”放沙发，点“设备”放吊灯。选沙发移动并旋转，记下坐标和角度 | 属性跟着变，分屏时两边显示同一布局 |
| □ 保存 | 点“保存布局”，刷新后进入“平面图” | 墙、沙发、灯都在。进入“物品清单”核对坐标和角度 |
| □ 控制 | 在平面图选吊灯，点电源。等设备确认后把亮度从 80% 调到 85% | 图上标记、设备列表和控制面板一致，能看到更新时间 |
| □ 查询 | 右下“状态历史”切换到“亮度 %”，展开确认记录 | 看到 85% 的记录；再调一次可看阶梯线 |

**现场讲解可以这样说**：“我先从空白画一间房，放沙发和灯，保存后刷新给大家看。现在把灯打开，再调一下亮度。等模拟设备确认后，图上、设备列表和右侧面板一起更新，下面还能查到刚才的记录。”

## 选试路线 · 看完整家庭

已保存过的库不能直接载入演示家庭。保留第一套数据，在项目目录另开 PowerShell，指定一个没用过的数据库文件名和空闲端口。

```powershell
$env:HOME_DB = 'runtime/week13-demo.sqlite'
$env:HOME_PORT = '8766'
.\start.bat
```

用 Edge 的 InPrivate 窗口打开 [第二套家庭](http://127.0.0.1:8766/)，使用第二个窗口的口令，点“载入演示家庭”。默认有 17 件物品，其中 9 台智能设备。再次使用同一数据库会恢复已有家庭。

- 试设备异常：客厅灯 → 控制与历史 → 模拟回报选择“拒绝” → 调亮度。原值应保留。改回“正常”，点“重试上次操作”。演示场景前可结束手动接管。
- 试场景：“场景与环境”选“夏日傍晚”，点“提交环境读数”，再点“回家”。查看空调目标 26 °C 和逐项结果。当前已有光照调节、温控和手动接管。人体存在检测、无人关闭及高湿除湿留待后续。

## 项目怎么分层

| 想看什么 | 代码入口 | 负责的事情 |
| --- | --- | --- |
| 展示 | [前端页面](../../frontend/src) | Login 登录，Dashboard 首页，Studio 编辑，Inventory 清单，Devices 控制，Scenes 场景 |
| 策略 | [policy](../../backend/app/policy) | layout 校验布局和绑定，scenes 根据环境和配置计算动作 |
| 控制 | [service.py](../../backend/app/control/service.py) | 校验参数、防止重复下发、处理超时和回报 |
| 设备 | [simulator.py](../../backend/app/devices/simulator.py) | 模拟正常、拒绝、离线、超时 |
| 数据 | [data](../../backend/app/data) | homes 保存户型，equipment 保存设备和历史，automation 保存环境和场景，db 管理事务及事件 |

前端用 React、Vite 和 Three.js。FastAPI 提供同源页面及接口，SQLite 默认保存在 `runtime/home.sqlite`。保存布局时提交版本号，旧标签页遇到冲突会保留草稿。手动操作和场景共用设备控制流程。HTTP 返回已受理后，前端通过 WebSocket 收到变化通知，再读服务端确认状态。改模板和场景参数看 [home.json](../../backend/config/home.json)。

## 遇到问题和反馈

- 启动窗口提示找不到命令时，先检查 `python --version`、`node -v`、`npm -v`。安装依赖失败请保留第一条报错。
- 提示端口占用时，在项目目录的 PowerShell 设置 `$env:HOME_PORT = '8767'`，再运行 `.\start.bat`，按新端口访问。测试结束在启动窗口按 Ctrl+C。
- 要重新从空白开始，换一个新的 `HOME_DB` 文件名。不要删除原库，也不要让两个服务同时写同一个库。
- 反馈时可以直接复制下面这段。代码改动另开分支，合并前请另一位组员复核。别把家庭口令、数据库或个人路径发到公开仓库。

```text
版本  feature/week13-demo（Git 用户可附 git rev-parse --short HEAD）
电脑和浏览器
建图 / 布放 / 保存刷新 / 控制 / 状态查询 各项结果
第一次出现问题的步骤
预期结果和实际结果
截图或第一条报错（已遮住口令）
```
