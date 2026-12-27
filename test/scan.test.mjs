import test from 'node:test';
import assert from 'node:assert/strict';
import { auditScan, parseScanCsv, scanCsv, simulateScan } from '../lib/scan.mjs';

const isolated = [[1], [2], [3], [4]];
const crossed = [[1, 3], [2, 4]];

test('四根独立线，正反扫按同一个驱动号对齐', () => {
  const scan = simulateScan({ groups: isolated });
  assert.deepEqual(scan.forward, ['-111', '0-11', '10-1', '110-']);
  assert.deepEqual(scan.reverse, ['-011', '1-01', '11-0', '111-']);
  const result = auditScan(scan);
  assert.equal(result.valid, false);
  assert.deepEqual(result.merged, [[1, 2], [2, 3], [3, 4]]);
  assert.deepEqual(result.reciprocal, []);
  assert.deepEqual(result.pairs, []);
  assert.deepEqual(result.issueCounts, {
    unknown: 0, asymmetric: 6, nontransitive: 4, disagreement: 6,
  });
});

test('交错两组，分轮双向判断也会误报 2、3', () => {
  const scan = simulateScan({ groups: crossed });
  const result = auditScan(scan);
  assert.deepEqual(result.reciprocal, [[1, 3], [2, 3], [2, 4]]);
  assert.equal(result.valid, false);
  assert.deepEqual(result.pairs, []);
  const witness = result.issues.find(issue => issue.code === 'nontransitive');
  const [a, b, c] = witness.pins.map(pin => pin - 1);
  const rows = scan[witness.round];
  assert.equal(rows[a][b] + rows[b][c] + rows[a][c], '001');

  const settled = simulateScan({ groups: crossed, gapUs: 12 });
  assert.deepEqual(auditScan(settled).pairs, [[1, 3], [2, 4]]);
});

test('独立枚举四针分组，分别核对四组时序条件下的两种判法', () => {
  // 每个针号选 0 至 3 号组，按导通关系去重。
  const partitions = new Map();
  for (let assignment = 0; assignment < 256; assignment++) {
    const buckets = [[], [], [], []];
    const labels = Array.from({ length: 4 }, (_, i) => (assignment >> (2 * i)) & 3);
    labels.forEach((label, i) => buckets[label].push(i + 1));
    const truth = [];
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        if (labels[i] === labels[j]) truth.push([i + 1, j + 1]);
      }
    }
    partitions.set(JSON.stringify(truth), { groups: buckets.filter(group => group.length), truth });
  }
  assert.equal(partitions.size, 15);
  const cases = [
    { capNf: 1, gapUs: 0, expected: [1, 14, 0, 1] },
    { capNf: 1, gapUs: 12, expected: [15, 15, 0, 15] },
    { capNf: 2, gapUs: 12, expected: [1, 1, 14, 1] },
    { capNf: 4, gapUs: 12, expected: [1, 14, 0, 1] },
  ];
  for (const { capNf, gapUs, expected } of cases) {
    let merged = 0;
    let reciprocal = 0;
    let unknown = 0;
    let accepted = 0;
    for (const [key, { groups, truth }] of partitions) {
      const scan = simulateScan({ groups, capNf, gapUs });
      const result = auditScan(scan);
      if (result.valid) {
        accepted++;
        assert.deepEqual(result.pairs, truth);
      } else {
        assert.deepEqual(result.pairs, []);
      }
      if (result.issueCounts.unknown) {
        unknown++;
        continue;
      }
      if (JSON.stringify(result.merged) === key) merged++;
      if (JSON.stringify(result.reciprocal) === key) reciprocal++;
    }
    assert.deepEqual([merged, reciprocal, unknown, accepted], expected);
  }
});

test('单独触发未知、不对称、缺少传递边、轮间不一致', () => {
  const checks = [
    { code: 'unknown', forward: ['-?', '1-'] },
    { code: 'asymmetric', forward: ['-0', '1-'] },
    { code: 'nontransitive', forward: ['-01', '0-0', '10-'] },
    { code: 'disagreement', forward: ['-0', '0-'], reverse: ['-1', '1-'] },
  ];
  for (const { code, forward, reverse = forward } of checks) {
    const result = auditScan({ forward, reverse });
    assert.equal(result.valid, false);
    assert.deepEqual(result.issues.map(issue => issue.code), [code]);
    assert.deepEqual(result.pairs, []);
    assert.deepEqual(result, JSON.parse(JSON.stringify(result)));
  }
  const empty = ['-1', '1-'];
  assert.equal(auditScan({ forward: empty, reverse: empty }).valid, true);
});

test('曲线和采样电压一致，覆盖低、不确定、高三个区间', () => {
  for (const [elapsedUs, volts, reading] of [[2, 0.5981885, '0'], [6, 1.4889216, '?'], [14, 2.4862300, '1']]) {
    const scan = simulateScan({ groups: isolated, gapUs: elapsedUs - 2 });
    assert.equal(scan.tauUs, 10);
    assert.equal(scan.elapsedUs, elapsedUs);
    assert.ok(Math.abs(scan.previousV - volts) < 1e-6);
    assert.equal(scan.forward[1][0], reading);
    assert.equal(scan.curve.find(point => point.us === elapsedUs).volts, scan.previousV);
    assert.deepEqual(scan, JSON.parse(JSON.stringify(scan)));
  }
  const slow = simulateScan({ groups: isolated, capNf: 4, gapUs: 12 });
  assert.equal(slow.tauUs, 40);
  assert.equal(slow.forward[1][0], '0');
  assert.equal(slow.forward[2][0], '1');
  assert.equal(slow.forward[3][0], '1');
  assert.ok(Math.abs(slow.previousV - 0.9745293) < 1e-6);
  const slower = simulateScan({ groups: isolated, capNf: 5, gapUs: 12 });
  assert.equal(slower.forward[2][0], '?');
  assert.equal(slower.forward[3][0], '1');
});

test('CSV 支持 BOM、CRLF、乱序和不确定读数，按驱动号导出', () => {
  const csv = '\uFEFFdrive,forward,reverse\r\n2,0-,?-\r\n1,-?, -0\r\n';
  assert.throws(() => parseScanCsv(csv), /应有/);
  const input = parseScanCsv(csv.replace(' -0', '-0'));
  assert.deepEqual(input, { forward: ['-?', '0-'], reverse: ['-0', '?-'] });
  assert.equal(scanCsv(input), 'drive,forward,reverse\r\n1,-?,-0\r\n2,0-,?-\r\n');
  assert.deepEqual(parseScanCsv(scanCsv(input)), input);
  assert.deepEqual(parseScanCsv(scanCsv(input).replaceAll('\r\n', '\n').trimEnd()), input);
});

test('拒绝缺行、重复编号、错列和无效字符', () => {
  const header = 'drive,forward,reverse\n';
  const row = '1,-0,-0\n';
  for (const tail of ['2,0-,0-,x', '1,0-,0-', '3,0-,0-', '02,0-,0-', '2,0-,0', '2,00,0-', '2,x-,0-', '2,0-,0-\n\n']) {
    assert.throws(() => parseScanCsv(header + row + tail), /[\u4e00-\u9fff]/);
  }
  assert.throws(() => parseScanCsv(header + row), /行读数/);
  assert.throws(() => parseScanCsv('drive,reverse,forward\n' + row + '2,0-,0-'), /表头/);
  for (const rows of [null, [], ['-'], ['-1', null], ['-1', '1-1'], ['--', '1-'], ['-1', '1X'], new Array(2)]) {
    const input = { forward: rows, reverse: rows };
    assert.throws(() => auditScan(input), /[\u4e00-\u9fff]/);
    assert.throws(() => scanCsv(input), /[\u4e00-\u9fff]/);
  }
  assert.throws(() => auditScan({ forward: ['-1', '1-'], reverse: ['-'] }), /行数/);
});

test('拒绝重复、缺号或越界的针号和非法时序', () => {
  for (const groups of [[], [[1]], [[1], [3]], [[1, 2], [1]], [[1, 1]], [[1, 2], []], [[1], [65]], [[1], ['2']]]) {
    assert.throws(() => simulateScan({ groups }), /[\u4e00-\u9fff]/);
  }
  for (const options of [{ capNf: 0 }, { pullKohm: NaN }, { gapUs: -1 }, { sampleUs: -1 }, { sampleUs: 20 }, { driveUs: Infinity }]) {
    assert.throws(() => simulateScan({ groups: isolated, ...options }), /[\u4e00-\u9fff]/);
  }
});

test('64 针密集矩阵，证据文本数量有上限', () => {
  const pins = Array.from({ length: 64 }, (_, i) => i + 1);
  const scan = simulateScan({ groups: [pins] });
  const result = auditScan(parseScanCsv(scanCsv(scan)));
  assert.equal(result.valid, true);
  assert.equal(result.pairs.length, 2016);
  assert.deepEqual(result.pairs.at(-1), [63, 64]);

  const rows = pins.map(i => pins.map(j => i === j ? '-' : (i + j) % 2 ? '0' : '1').join(''));
  const conflict = auditScan({ forward: rows, reverse: rows });
  assert.equal(conflict.valid, false);
  assert.equal(conflict.issueCounts.nontransitive, 2 * 64 * 32 * 31);
  assert.equal(conflict.issues.length, 1);
  assert.deepEqual(conflict.pairs, []);
});
