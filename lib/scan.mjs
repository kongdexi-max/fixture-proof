const MAX_PINS = 64;
const SUPPLY_V = 3.3;
const LOW_V = 1.155;
const HIGH_V = 2.145;

function validateRows(input) {
  const { forward, reverse } = input ?? {};
  if (!Array.isArray(forward) || !Array.isArray(reverse)) {
    throw new TypeError('正扫和反扫都应为字符串数组。');
  }
  const n = forward.length;
  if (n < 2 || n > MAX_PINS || reverse.length !== n) {
    throw new RangeError('两轮行数须相等，针数须为 2 至 64。');
  }
  for (const [label, rows] of [['正扫', forward], ['反扫', reverse]]) {
    for (let i = 0; i < n; i++) {
      const row = rows[i];
      if (typeof row !== 'string' || row.length !== n) {
        throw new TypeError(`${label}驱动 ${i + 1} 应有 ${n} 个字符。`);
      }
      for (let j = 0; j < n; j++) {
        if (i === j ? row[j] !== '-' : !'01?'.includes(row[j])) {
          throw new TypeError(`${label}驱动 ${i + 1}、读针 ${j + 1} 应为 ${i === j ? '-' : '0、1 或 ?'}。`);
        }
      }
    }
  }
  return n;
}

export function auditScan(input) {
  const n = validateRows(input);
  const { forward, reverse } = input;
  const merged = [];
  const reciprocal = [];
  const issues = [];
  const issueCounts = { unknown: 0, asymmetric: 0, nontransitive: 0, disagreement: 0 };

  // 每类只保留第一处证据，避免密集矩阵生成大量重复文本。
  function firstOccurrence(code) {
    issueCounts[code]++;
    return issueCounts[code] === 1;
  }

  for (const [round, rows] of Object.entries({ forward, reverse })) {
    const label = round === 'forward' ? '正扫' : '反扫';
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const reading = rows[i][j];
        if (reading === '?' && firstOccurrence('unknown')) {
          issues.push({
            code: 'unknown', round, pins: [i + 1, j + 1],
            message: `${label}驱动 ${i + 1} 时，针 ${j + 1} 的读数不确定。`,
          });
        }
        if (i < j && reading !== '?' && rows[j][i] !== '?' && reading !== rows[j][i]) {
          if (firstOccurrence('asymmetric')) {
            issues.push({
              code: 'asymmetric', round, pins: [i + 1, j + 1],
              message: `${label}中 ${i + 1}→${j + 1} 读 ${reading}，${j + 1}→${i + 1} 读 ${rows[j][i]}。`,
            });
          }
        }
        if (reading !== '0') continue;
        for (let k = 0; k < n; k++) {
          if (rows[j][k] === '0' && rows[i][k] === '1' && firstOccurrence('nontransitive')) {
            issues.push({
              code: 'nontransitive', round, pins: [i + 1, j + 1, k + 1],
              message: `${label}中 ${i + 1}→${j + 1} 和 ${j + 1}→${k + 1} 都读低，${i + 1}→${k + 1} 却读高。`,
            });
          }
        }
      }
    }
  }

  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      const f = forward[i][j];
      const r = reverse[i][j];
      if (f !== '?' && r !== '?' && f !== r && firstOccurrence('disagreement')) {
        issues.push({
          code: 'disagreement', round: 'both', pins: [i + 1, j + 1],
          message: `驱动 ${i + 1} 时，针 ${j + 1} 在正扫读 ${f}，反扫读 ${r}。`,
        });
      }
      if (i >= j) continue;
      const lowIJ = f === '0' || r === '0';
      const lowJI = forward[j][i] === '0' || reverse[j][i] === '0';
      if (lowIJ && lowJI) merged.push([i + 1, j + 1]);
      if (f === '0' && r === '0' && forward[j][i] === '0' && reverse[j][i] === '0') {
        reciprocal.push([i + 1, j + 1]);
      }
    }
  }
  const valid = issues.length === 0;
  return { valid, pairs: valid ? reciprocal : [], merged, reciprocal, issues, issueCounts };
}

function pinGroups(groups) {
  if (!Array.isArray(groups) || groups.length === 0) {
    throw new TypeError('请提供完整的针号分组。');
  }
  const byPin = [];
  let count = 0;
  for (const group of groups) {
    if (!Array.isArray(group) || group.length === 0) {
      throw new TypeError('每组至少要有一个针号。');
    }
    for (const pin of group) {
      if (!Number.isInteger(pin) || pin < 1 || pin > MAX_PINS) {
        throw new RangeError('针号须为 1 至 64 的整数。');
      }
      if (byPin[pin - 1] !== undefined) throw new RangeError(`针号 ${pin} 重复。`);
      byPin[pin - 1] = group;
      count++;
    }
  }
  if (count < 2 || count !== byPin.length) {
    throw new RangeError('须有 2 至 64 个针号，从 1 起连续编号。');
  }
  return byPin;
}

export function simulateScan(input) {
  const { groups, gapUs = 0, capNf = 1, pullKohm = 10, sampleUs = 2, driveUs = 20 } = input ?? {};
  const byPin = pinGroups(groups);
  if (![gapUs, capNf, pullKohm, sampleUs, driveUs].every(Number.isFinite) ||
      gapUs < 0 || capNf <= 0 || pullKohm <= 0 || sampleUs < 0 || sampleUs >= driveUs) {
    throw new RangeError('电容和上拉电阻须为正数，空档非负，采样时刻须在拉低期间。');
  }
  const tauUs = pullKohm * capNf;
  const elapsedUs = gapUs + sampleUs;
  const periodUs = driveUs + gapUs;
  const endUs = Math.max(5 * tauUs, periodUs + elapsedUs);
  if (tauUs === 0 || !Number.isFinite(endUs)) {
    throw new RangeError('时间或时间常数超出可计算范围。');
  }
  const voltage = us => -SUPPLY_V * Math.expm1(-us / tauUs);

  function sweep(reverse) {
    const rows = new Array(byPin.length);
    const lastDrive = new Map();
    for (let step = 0; step < byPin.length; step++) {
      const source = reverse ? byPin.length - 1 - step : step;
      const active = byPin[source];
      rows[source] = byPin.map((group, pin) => {
        if (pin === source) return '-';
        if (group === active) return '0';
        if (!lastDrive.has(group)) return '1';
        const periods = step - lastDrive.get(group) - 1;
        const volts = voltage(elapsedUs + periods * periodUs);
        if (volts <= LOW_V) return '0';
        if (volts >= HIGH_V) return '1';
        return '?';
      }).join('');
      lastDrive.set(active, step);
    }
    return rows;
  }

  const times = new Set([elapsedUs, periodUs + elapsedUs]);
  for (let i = 0; i <= 100; i++) times.add(endUs * (i / 100));
  const curve = Array.from(times).sort((a, b) => a - b).map(us => ({ us, volts: voltage(us) }));
  return {
    forward: sweep(false), reverse: sweep(true),
    tauUs, previousV: voltage(elapsedUs), elapsedUs, gapUs, sampleUs, driveUs,
    supplyV: SUPPLY_V, lowV: LOW_V, highV: HIGH_V, curve,
  };
}

export function parseScanCsv(text) {
  if (typeof text !== 'string') throw new TypeError('请提供 CSV 文本。');
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/);
  if (lines.at(-1) === '') lines.pop();
  if (lines.shift() !== 'drive,forward,reverse') {
    throw new TypeError('CSV 表头须为 drive,forward,reverse。');
  }
  const n = lines.length;
  if (n < 2 || n > MAX_PINS) throw new RangeError('CSV 须有 2 至 64 行读数。');
  const forward = new Array(n);
  const reverse = new Array(n);
  for (const [index, line] of lines.entries()) {
    const cells = line.split(',');
    if (cells.length !== 3 || !/^[1-9][0-9]*$/.test(cells[0])) {
      throw new TypeError(`CSV 第 ${index + 2} 行须包含驱动号、正扫和反扫三列。`);
    }
    const pin = Number(cells[0]);
    if (pin > n || forward[pin - 1] !== undefined) {
      throw new RangeError(`CSV 第 ${index + 2} 行的驱动号超出范围或重复。`);
    }
    forward[pin - 1] = cells[1];
    reverse[pin - 1] = cells[2];
  }
  validateRows({ forward, reverse });
  return { forward, reverse };
}

export function scanCsv(input) {
  validateRows(input);
  const { forward, reverse } = input;
  const lines = ['drive,forward,reverse'];
  for (let i = 0; i < forward.length; i++) {
    lines.push(`${i + 1},${forward[i]},${reverse[i]}`);
  }
  return lines.join('\r\n') + '\r\n';
}
