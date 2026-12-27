# 先验夹具 · Fixture Proof

**按左开关，右灯亮了。测试仪怎么还会说通过？**

电路板把左边接到右边，测它的夹具又把右边接回左边。测试单上看不出异常。先验夹具读取嘉立创 EDA 的原生工程和两轮通断记录，列出能解释读数的接法，帮你选下一次独立检查。

适合刚做出第一套测试夹具、手里还没有独立验过的好板的人。如果能直接查尾线，或者有确认过的参考件，也可以用它们缩小范围。

## 用四个点试一次

推荐 Node.js 24。只跑命令行和自动测试时无需安装依赖。所有命令都从仓库根目录运行。

```sh
git clone https://github.com/kongdexi-max/fixture-proof.git
cd fixture-proof
node cli.mjs demo hidden
node cli.mjs demo bridge
node --test
```

要看开关、夹具和扫描曲线，在同一目录继续执行以下两行。

```sh
npm ci
npm run dev
```

打开终端显示的本机地址。按一下开关，再切换电路板和夹具的接法。取下板后，比较「只接左边」和「只接下排」。最后打开「工程核对」，选择另一种读数。也可以运行 `npm run build`，保留同目录生成的两个文件，直接打开 `dist/index.html`。界面不上传文件，无需密钥或模型服务。

## 验证案例

[原创四点样板](examples/four-point/README.md)的设计通路为 1–3、2–4。这里的读数全部由模型生成。除 `open` 外，假设上排已经独立核对，只有 3、4 可能接反。

| 运行命令 | 可核对的预期结果 |
| --- | --- |
| `node cli.mjs demo hidden` | `ambiguous`。仪表符合设计，但两种接法中只有一种板端正确 |
| `node cli.mjs demo symmetric` | `ambiguous`。连接下排 3、4 后仍有两种解释 |
| `node cli.mjs demo bridge` | `different`。单接 1、3 却只读到 1、4，剩下的板端通路与图纸不同 |
| `node cli.mjs demo good` | `consistent`。单接 1、3 也只读到 1、3，剩下的板端通路与图纸相符 |
| `node cli.mjs demo open` | `ambiguous`。允许四点中的任意一对互换，接下排后还剩 3 种解释 |
| `node cli.mjs demo slow` | `rescan`。四个互不相连的位置在模拟扫描中出现矛盾，暂停判定 |
| `node cli.mjs demo unknown` | `rescan`。一个未知读数没有被当成断开 |
| `node cli.mjs demo conflict` | `conflict`。空夹具导通，当前接线范围无法解释 |

## 换成自己的工程

1. 在「读入工程」中选择同一份嘉立创 EDA 专业版文件夹工程里的 `.eprj3` 和 `pcb/板名.epcb2`。先检查版本、文件名和文档归属。不能用 Gerber、截图或压缩包代替。
2. 按可辨认的物理位置选 2 至 64 个焊盘。确认仪表号和可以独立定位的点。没有证据排除某个位置时，保留「可能接错」。
3. 填入完整的正扫、反扫。待测板取下以后，才把空夹具、独立跳线、尾线或参照件的记录分别加入。导出 JSON，和对应原生文件一起留存。读回时重新计算，不沿用旧结论。
4. 仅限已确认可安全做通断检查的断电、隔离、无源直连通路。模型按所选焊盘的声明网名比较，不证明 PCB 已布通，不处理带电测量、器件特性或多对同时换位。自洽的读数也可能来自错误的仪表。没有独立证据时保留分歧。

[文件与案例命令](docs/cli.md) · [原生工程约束](docs/eda.md) · [读数格式与时序](docs/scan.md) · [如何选择补测](docs/proof.md) · [目标验收表](docs/acceptance.md)

## 开发记录与许可

本公开仓库于 2026-12-27 启动。此前有过固定资料的研究原型、可视化演示和公开讨论。这里从原生工程读取、参数化推理、扫描核对和自制样板重新实现可复用工具。此前工作的过程不计入本仓库的提交记录，没有导入原研究代码或第三方工程。资格及完成情况由主办方核定。

原创代码按 [MIT 许可证](LICENSE) 发布。网页使用 [Three.js](https://github.com/mrdoob/three.js) 渲染，构建依赖 [esbuild](https://github.com/evanw/esbuild)，各自保留原许可证。仿真和示范读数均未作为硬件测量或用户试用数据。

#嘉立创EDA AI生态热身赛
