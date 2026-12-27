# 四个测试点，怎么发现下排接反

从顶面看，标题在上，DEMO ONLY 在下。每个测试点只有 1 脚。读入 [工程索引](FourPoint.eprj3) 时保留同目录下的 [PCB 文件](pcb/FourPoint.epcb2)。

```text
         FOUR POINT  /  01

       ● TP1       TP2 ●
       │               │
       │  A         B  │
       │               │
       ● TP3       TP4 ●

            DEMO ONLY
```

左列 TP1.1 与 TP3.1 共用 LOOP_A，右列 TP2.1 与 TP4.1 共用 LOOP_B。两条顶层铜线各自连接同列的两个焊盘。其余四对分属不同网络。

**反例**　保持板子和上排不变，只交换夹具下排的 3、4 两个接点。此时夹具侧预期相通的组合变成 1–4、2–3。两次都有两对相通，只统计对数会漏掉这次交换。这是推演，未做实物测量。

## 从原文件复核

在本目录运行以下命令。第一条只需 Python 3.9 或更高版本，第二条需要嘉立创 EDA 专业版命令行。

```powershell
python -B .\verify.py
lceda-pro format validate --file .\pcb\FourPoint.epcb2
```

- [verify.py](verify.py) 专门核对这个固定样例的索引、板号、封装引用、孔径、位号、坐标、网络和走线端点。它会列出所有六对组合，其中两对有直接走线。它不解析任意工程，也不检查全部铜皮、电气规则或制造间距。
- JLCEDA Pro 4.1.128.eafc08c8 的默认严格检查读取了 56 条记录，包含 1 个封装文档和 1 个 PCB 文档。`ok` 和 `value.ok` 均为真，0 个错误、0 个警告、1 条提示。提示 `REF_UNVERIFIABLE` 指向第 18 行的 `META.board`。单文件校验器看不到外部工程索引，前一条命令已单独核对它与 `profile.pcbs`、`profile.boards` 的关联。

| 位置 | 位号与脚号 | 中心坐标（mil） | PCB 文件行号 |
| --- | --- | --- | --- |
| 左上 | TP1.1 | (300, −275) | 39–42 |
| 右上 | TP2.1 | (900, −275) | 43–46 |
| 左下 | TP3.1 | (300, −625) | 47–50 |
| 右下 | TP4.1 | (900, −625) | 51–54 |

板框 1200 × 900 mil。第 15 行定义一个外径 100 mil、孔径 40 mil 的圆形金属化通孔焊盘，四个测试点复用该封装。第 55、56 行分别定义左、右两条宽 24 mil 的顶层走线。

本例为原创无源 PCB 输入样本，未附原理图。未在桌面编辑器中打开或回存，未做全工程校验、打板或实测，请勿据此制板。

格式参考见 [嘉立创 EDA 专业版文件夹工程说明](https://github.com/easyeda/easyeda-eprj3-format) 和 [图元格式定义](https://github.com/easyeda/easyeda-format-skill)。
