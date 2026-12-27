# 目标验收表

适用于公开仓库当前的本地工具。开发目标见[最初的说明](https://github.com/kongdexi-max/fixture-proof/blob/731018c/README.md)。以下是自验步骤，未代替赛事立项、官方验收或实物验证。

| 目标 | 操作 | 预期与通过条件 | 现有限制 |
| --- | --- | --- | --- |
| 追到具体焊盘 | `node cli.mjs inspect examples/four-point/FourPoint.eprj3 examples/four-point/pcb/FourPoint.epcb2` | 四个端点位于第 42、46、50、54 行，网络依次为 LOOP_A、LOOP_B、LOOP_A、LOOP_B | 只覆盖支持的专业版文件夹工程 |
| 拒绝错版 | `node --test test/eda.test.mjs test/session.test.mjs` | 拒绝标题、文档归属、网名引用或文件指纹不符的输入 | 对文件的核对不能证明其来源 |
| 暴露同读数反例 | 依次运行 `node cli.mjs demo hidden`、`node cli.mjs demo symmetric` | 两次都保留两个解释，一个符合设计，一个不符合 | 已独立核实上排 |
| 选择有用的一次复查 | `node cli.mjs demo bridge`、`node cli.mjs demo good` | 同样单接 1、3，外部读数不同，判断分别为 different 和 consistent | 仅限所选端点，最多换一对线 |
| 只纠正夹具，保留原板 | 运行 `node cli.mjs demo retest` 或选择「换线后复测」 | 板上仍是 1–4、2–3。测试机从放行变为拦下，复测不继承纠正前的读数 | 四点模型示例，假设测试机的接线已全部核正 |
| 遇到矛盾停止 | `node cli.mjs demo conflict`、`node cli.mjs demo unknown` | 空夹具出现通路时返回 conflict，未知读数触发 rescan | 不据此推断具体硬件病因 |
| 分清扫描残留 | 网页「扫描时序」先复现误报，再点等待 12 µs，将电容改为 4 nF | 在 1 nF 示例中由矛盾恢复，增大电容会再次改变判断 | 参数与波形均为理想化仿真，不是仪器建议值 |
| 回读与复算 | 按下方命令运行浏览器检查 | 导出后由命令行从两份原生文件、完整扫描和补测重算，结果逐字段一致。未核对的改动禁止导出 | 无账号和远程存储，需自行保留导出的文件 |
| 直接操作模型 | 点模型开关，向下压板，向上取板，拖线 3 到 4、1 到 3，最后交换底部插头 | 第一次不能排除两种解释，第二次读到 1、4，交换前后分别显示合格、不合格。取消拖动不改变结论。复测时旧补测与新读数分开 | 四点演示限定上排已核实。实际接线需另行确认 |
| 任意两点 | `node --test test/session.test.mjs` | 六对、十二个拖动方向逐一复算。两对无法区分，其他四对可区分。无效端点不得接线 | 通断模型，不预测接触电阻和机械寿命 |
| 三维与降级 | 默认及 `--flat` 分别运行浏览器检查 | 左右开关、双重接反、无效和有效跳线都可操作，不能使用 WebGL 时显示二维图 | 自动测试使用浏览器视口，未验证手机真机性能 |

## 独立复验

基础检查只需 Node.js 24 和 Python 3.9 以上。样板检查直接解析原生记录，不调用工具自身的连通推理。

```sh
node --test
python examples/four-point/verify.py
```

浏览器检查是可选步骤。可使用 Python 3.11 的单独环境、Playwright 与 Chromium。若已装 Chrome，可给检查脚本传 `--chrome` 和本机程序路径，略过下载浏览器的命令。检查脚本只打开本机生成的网页和仓库自带的样板。

```sh
npm ci
npm run build
python -m pip install playwright
python -m playwright install chromium
python tools/browser_check.py
python tools/browser_check.py --flat
```

命令行对比时，`audit` 的进程码 2 表示工具完成运行但没有得到一致通过的结论。测试脚本会同时核对进程码与报告体。所有参考读数都来自模型。硬件、生产节拍、真人理解度及多家模型兼容性没有列为通过项。
