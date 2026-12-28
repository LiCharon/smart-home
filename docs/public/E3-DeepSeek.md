# E3 智能家居语句控制

适配主分支 e47a14d。只控制当前家庭已保存、已绑定的模拟设备。每次解析一台设备的一个动作，先预览再确认。沿用现有用户、命令、审计与状态推送，无新增数据库表或第三方运行依赖。Python 3.11 及以上，推荐使用项目现有 Python 环境和 Node.js 24。

## 本机运行

首次按仓库 README 构建前后端。Windows 可在仓库根目录运行 start.bat，构建结束看到服务地址后用 Ctrl+C 停止。以下命令均在仓库根目录的 PowerShell 执行。

- 离线演示用 `.\backend\.venv\Scripts\python.exe run_e3.py --local`。
- 接口自检用 `.\backend\.venv\Scripts\python.exe run_e3.py --check`。仅向 DeepSeek 发送一次模拟客厅灯指令，可能产生少量 API 费用。不会读取家庭数据库或操作设备。没有成功验证时返回非零退出码。
- 启动模型演示用 `.\backend\.venv\Scripts\python.exe run_e3.py`。优先读取 DEEPSEEK_API_KEY，未设置时在终端隐藏输入，直接回车使用本地规则。自检和启动是两个独立进程，未设置环境变量时需要分别输入。不要把密钥放入源码、前端、截图或 Git。
- 访问 http://127.0.0.1:8773 ，从 runtime/e3-demo.initial-accounts.json 读取本机生成的账号。使用管理员登录并载入演示家庭。此入口使用单独的 runtime/e3-demo.sqlite，端口占用时在命令后追加 `--port 8774`。与旧版同时运行时请用单独的浏览器配置或隐私窗口。
- 正常项目启动入口仍为 start.bat 或 launch.py，使用原有数据库。若已设置 DEEPSEEK_API_KEY，后端会自动尝试调用模型。演示启动器仅访问官方地址，忽略兼容接口变量。

## 操作与边界

在顶部打开“语句控制”，输入语句，点击“解析指令”。出现多台候选时点选一台。核对房间、设备、动作、参数和解析来源，120 秒内点“确认执行”。点取消、修改文本或关闭弹窗会清除预览。修改空调设定温度不会自动开机，开机需要另发一条指令。演示中可使用“打开客厅灯”“把主卧灯光调暗到30%”“把客厅空调调到26度”“把客厅窗帘打开一半”“开启主卧加湿器”。设备未在户型中布放时，先添加并保存。

| 设备 | 允许的动作示例 |
|---|---|
| 灯、空调、窗帘 | 开关灯，亮度与色温，空调开关、设温、模式、风速，窗帘开度 |
| 冰箱、电视、洗衣机、空气净化器、加湿器、除湿器、电热毛巾架 | 开关 |
| 电热水器、暖风浴霸、排气扇、智能马桶 | 开关，分别支持温度、模式、风速、模式 |

温湿度计只读。门锁、总闸只允许原专用面板验证。访客仅能在原访客界面按设备授权范围操作，不能使用语句控制。两个语句 POST 接口对访客均返回 403。总闸断电拒绝解析和执行。设备离线、拒绝、超时沿用控制层结果。环境自动化遵循原手动接管规则。

## 数据流与配置

1. 前端 LanguageControl 调用 POST /api/language/preview，参数为 text、可选 selection（候选设备 ID）和 localOnly。目标不唯一时只返回 choices，既不访问模型也不生成控制命令。
2. 未勾选“仅本地解析”且服务器配置了模型时，语句、单台候选的房间、名称、类型、临时编号与动作范围会发送给模型。请勿输入个人隐私或密码。云端默认 POST https://api.deepseek.com/chat/completions，模型 deepseek-flash，关闭思考，JSON 输出。模型仅返回 room、device、action、parameter。没有密钥、请求失败、响应异常或与可识别的明确本地指令冲突时，优先使用通过校验的本地解析结果。两者都无法确定时拒绝提交。仅本地模式不会联网请求模型。
3. 后端核验白名单、绑定和参数。POST /api/language/confirm 仅接收 token。确认凭据绑定登录会话和成员，重启或过期后重新解析。确认时复核当前设备，交给原有 service.submit 以手动命令执行。重复确认沿用同一请求号。前端通过 GET /api/commands/{id} 读取结果，原系统同步状态。可在“操作记录”查看成员、目标设备、最终结果及原因，命令记录操作者和实际参数，不额外入库完整语句。
4. 普通启动入口保留原适配器的 HOME_LLM_MODEL、HOME_LLM_URL 与 HOME_LLM_API_KEY 兼容设置。使用第三方兼容端点前需自行核实数据流向。官方密钥只使用 DEEPSEEK_API_KEY。接口说明见 [DeepSeek 文档](https://api-docs.deepseek.com/zh-cn/)。

## 复测

在项目根目录运行下列命令。最后一项需要当前虚拟环境已安装 Playwright，且本机有 Edge。常规测试使用临时库和模拟模型，不消耗 API 额度。

~~~powershell
.\backend\.venv\Scripts\python.exe -m pytest -q backend/tests
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run build
.\backend\.venv\Scripts\python.exe tests/language.py
~~~

上线前另用 --check 核实真实模型。仅适合本机课程演示，不连接真实家电。
