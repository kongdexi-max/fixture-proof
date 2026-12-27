# 从原始文件复算

命令行只用 Node.js 内置模块，在仓库根目录用 Node.js 24 运行。输出带有文件指纹、原始读数和假设范围。无论报告上次写的结果是什么，重新核对都从输入计算。

## 九个例子

| 运行 | 预期状态 | 该看什么 |
| --- | --- | --- |
| `node cli.mjs demo hidden` | ambiguous | 两种针表都符合带板读数，一种板端接对、一种接反 |
| `node cli.mjs demo bridge` | different | 只接左边的 1、3，却读到 1、4。只剩下排互换这一种解释 |
| `node cli.mjs demo retest` | different | 按已核正的测试线重测 `bridge` 里的同一块板，检测到 1–4、2–3 |
| `node cli.mjs demo good` | consistent | 独立连接 1、3，也读到 1、3。剩余解释符合图纸 |
| `node cli.mjs demo symmetric` | ambiguous | 只接 3、4，交换两端后读数不变，仍有两种解释 |
| `node cli.mjs demo open` | ambiguous | 四点都可能换位，一次补测后仍有分歧 |
| `node cli.mjs demo conflict` | conflict | 空夹具上已出现导通，一对互换无法解释 |
| `node cli.mjs demo unknown` | rescan | 某个电平不确定，暂停判断 |
| `node cli.mjs demo slow` | rescan | 释放后等待不足，反向再扫时读数出现矛盾 |

案例均用自制工程和模型输入。前四项假定上排已独立核实，仅下排可能互换。先读[推理范围](proof.md)，再判断你的板子是否适用。

## 读自己的文件

取同一份嘉立创 EDA 专业版原生目录里的工程索引和对应板文件。支持范围见[工程约束](eda.md)。先用仓库中的文件走一次。以下命令按行执行，文件名已存在时请换名。

```sh
node cli.mjs inspect examples/four-point/FourPoint.eprj3 examples/four-point/pcb/FourPoint.epcb2
node cli.mjs template examples/four-point/FourPoint.eprj3 examples/four-point/pcb/FourPoint.epcb2 TP1.1 TP2.1 TP3.1 TP4.1 --out run.json
node cli.mjs audit examples/four-point/FourPoint.eprj3 examples/four-point/pcb/FourPoint.epcb2 run.json
```

1. 在 `inspect` 输出中核实名称、网络、坐标和原文件行号。用实际的物理位置顺序列出 2 至 64 个端点。若位号和脚号不能唯一定位，可写成 `"@42"` 指定原文件的焊盘行。
2. `template` 生成空表。默认仪表通道与物理位置同序，所有位置都可以独立定位且允许其中一对互换。按事实修改 `setup.nominal`、`setup.accessible`、`setup.uncertain`。空白读数均为未知，所以上面的第三条命令应暂停判断。
3. 把两轮读数按[CSV 约定](scan.md)保存。先执行 `node cli.mjs scan measured.csv`，再给第三条命令追加 `--csv measured.csv --out result.json`。勿用软件复制一轮读数充当复测。给出的场景只限断电、隔离、已确认可做通断检查的无源通路。
4. 在报告中核对 `diagnosis.nextJumper` 与 `diagnosis.nextDirect`。如需补测，保留原输入，按实际观察向 `run.checks` 追加记录，再把整份报告交给 `audit`。演示案例和已有补测的记录都不允许直接换入外部 CSV。换板、换工程或改针表须另起一次核对。
5. `audit` 接受空表、已填的原始记录或完整报告。若导出了多个文件，必须同时留存对应的两个原生文件。文件指纹只能核对字节是否相同，不能证明输入来自实物。

## 复查补测的输入

```sh
node cli.mjs demo bridge --out example.json
node cli.mjs audit examples/four-point/FourPoint.eprj3 examples/four-point/pcb/FourPoint.epcb2 example.json
```

第二条命令应返回 `different`。在 `example.json` 的 `run.checks` 中可以看到独立跳线的完整两轮记录。所有编号从 1 开始。物理位置和仪表通道分开记录。

| kind | 物理条件 | 需要的输入 |
| --- | --- | --- |
| jumper | 取下板，只让两个确定的物理位置导通 | `pins` 为位置对，`scan` 是全量读数 |
| empty | 取下板及一切外接导线 | `scan` 是空夹具读数 |
| direct | 独立查一根尾线 | `pin` 为物理位置，`meter` 为确认的通道 |
| reference | 有独立核实过的参照件 | `pairs` 为全部导通的物理位置对，`scan` 为参照件读数 |

`audit` 只在剩余解释都与设计相符时返回进程码 0。其余判断返回 2，`scan` 在读数不自洽时也返回 2。命令、文件、格式或绑定错误返回 1。`demo` 的成功指案例正常运行，故意制造矛盾的案例也返回 0。任何状态都不构成实物合格证。
