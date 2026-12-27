# 读取嘉立创 EDA 专业版 PCB

`lib/eda.mjs` 只接收文本，适用于现代浏览器和 Node.js 24。它不读写磁盘、不访问网络，也不会执行工程内的代码。由调用方从同一份文件夹工程选择 `.eprj3` 和 `pcb/<标题>.epcb2`，按 UTF-8 解码。

## 调用

```js
import { listBoards, readBoard } from './lib/eda.mjs';

// 浏览器中的 projectFile 和 pcbFile 均由用户选择
const projectText = await projectFile.text();
const choices = listBoards(projectText);
const board = readBoard(await pcbFile.text(), { projectText, pcbName: pcbFile.name });
if (!board.bound) throw new Error('尚未完成工程匹配');
console.table(board.pads);
console.log(board.warnings);
```

`listBoards(projectText)` 从 `profile.pcbs` 读取清单，返回数组。每项包含标题 `name`、预期文件名 `file`、文档 `uuid`、字符串版本号 `version` 和板组 `board`。清单只表示工程声明的文件，实际文件是否存在由调用方确认。顶层 `pcb_count` 可能与清单不一致。

`readBoard(pcbText, { projectText, pcbName } = {})` 返回 `{ name, uuid, version, bound, pads, warnings }`。只接受一个 PCB 文档，允许同时包含所需封装和器件。错误抛出异常。发现多个 PCB、版本或标题冲突、缺失引用、重复位号、同脚号不同网络等情况时，应停止本次导入并清空上次选择。

- `bound: true` 表示清单与原文的 PCB 文档 UUID、版本、标题和所选文件名均相符，板组无冲突。板组允许双方都为空。
- 未给工程、未给文件名或缺少任一侧版本时，返回 `bound: false` 并警告。工程清单无效或已知信息相互冲突会报错。
- 元数据不能防止文件内容被改写。需要追溯版本时，另存两份输入的文件指纹。不要将其他板的选择或接线表直接套用到新版本。
- 页面显示的位号、网络名、标题及异常信息均来自外部输入，请按纯文本渲染。

## 焊盘字段

每一项对应一个物理焊盘，按原始记录的行号升序排列。

| 字段 | 含义 |
| --- | --- |
| `ref`, `pin` | 位号、脚号，均保留为字符串。独立焊盘用保留位号 `@PAD`，脚号取独立焊盘编号 |
| `kind` | 元件焊盘为 `component`，带编号和网络的独立焊盘为 `standalone` |
| `net` | 原始网络名。空串表示未分配，两个空串不能视为同网 |
| `line` | 原文件从 1 开始的 `PAD_NET` 或独立 `PAD` 行号 |
| `key` | 由文档、元件和物理焊盘 ID 组成的字符串，供同一份输入内区分同号焊盘，不含版本 |
| `x`, `y` | 顶视图下焊盘名义中心的 PCB 绝对坐标，单位 mm，向右、向上为正。几何依据不足时两者均为 `null` |
| `side` | `top` 顶层、`bottom` 底层、`both` 多层、`unknown` 未确认。该值仅描述层别 |

同一脚号可能包含多块同网铜盘。界面应同时展示行号和位置，按 `key` 选择，避免用 `ref.pin` 覆盖其他物理焊盘。独立焊盘缺少编号或网络时跳过并计数提醒。

## 解析边界

1. 处理逐行的 `DOCHEAD` 日志，记录末尾允许有分隔符。同文档内同类型、同 ID 取较大 `ticket`，空内容代表删除，冲突的同票记录报错。暂挂、撤销、整文档删除和重复文档需先由 EDA 整理。
2. 用 `PAD_NET` 里的元件 ID、脚号、封装内焊盘 ID 交叉核对。优先使用元件的 `Footprint` 属性，缺省时回查器件属性。要求嵌入所需封装、位号完整、带编号的封装焊盘各有映射。启用引脚交换的元件暂不支持。
3. 封装焊盘中心先减封装画布原点，底层放置时翻转局部 Y，再按元件角度逆时针旋转并加元件位置。原始 mil 乘 0.0254 换算为 mm。PCB 画布显示单位不改变原始单位，显示原点不从绝对位置扣除。缺少封装原点、位置、角度或明确解锁内部图元时不推算元件焊盘坐标。
4. 只读取设计中声明的网络。没有带网络的直线或圆弧时提示复查，有走线也不能说明网络已经接通。没有对铺铜、过孔、阻焊、孔偏移、铜面形状、器件遮挡或装配公差做可达性验证。禁止将坐标直接作为探针下压位置。
5. 本模块面向文件夹工程的单 PCB 文本，不解包 `.epro2`、不读取 SQLite、拼板或完整工程历史，也不替代 EDA 自身的格式检查和设计规则检查。

## 检查与参考

从仓库根目录运行 `node --test test/eda.test.mjs`。测试只用原创的最小记录片段，覆盖工程匹配、删除与覆盖、旋转和翻板、同脚多焊盘及损坏输入。

格式依据见 [EasyEDA 文件夹工程说明](https://github.com/easyeda/easyeda-eprj3-format)、[PCB 记录清单](https://github.com/easyeda/easyeda-format-skill/blob/main/skill_en/documents/PCB.md)、[焊盘网络](https://github.com/easyeda/easyeda-format-skill/blob/main/skill_en/primitives/PCB/pad_net.md) 和 [画布与坐标](https://github.com/easyeda/easyeda-format-skill/blob/main/skill_en/primitives/PCB/canvas.md)。
## 网名核对

若板文档有 NET 清单，所有被读取的非空焊盘网名必须能在清单中找到。清单缺失时显示警告。即使有带网名的走线，也不能据此确认每个焊盘已实际布通。需另行检查布线和实物。
