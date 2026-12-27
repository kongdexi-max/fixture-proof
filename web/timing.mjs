import { auditScan, simulateScan } from '../lib/scan.mjs';

const groups = [[1], [2], [3], [4]];
const levels = { '0': '低', '1': '高', '?': '不确定', '-': '驱动' };

function trace(scan, width, height) {
  const left = 58;
  const right = width - 14;
  const top = 36;
  const bottom = height - 35;
  const span = Math.max(40, Math.ceil(1.5 * scan.tauUs / 10) * 10);
  const x = us => left + us / span * (right - left);
  const y = volts => bottom - volts / scan.supplyV * (bottom - top);
  const cursor = x(scan.elapsedUs);
  const point = y(scan.previousV);
  const label = Math.max(left + 26, Math.min(cursor, right - 45));
  const step = width < 540 ? 10 : 5;
  const marks = [];
  for (let us = 0; us <= span; us += step) {
    marks.push(`<path d="M${x(us)} ${top}V${bottom + 6}" class="timing-grid"/>
      <text x="${x(us)}" y="${bottom + 24}" text-anchor="middle">${us}</text>`);
  }
  const axis = [scan.supplyV, scan.highV, scan.lowV, 0].map(v => `
    <path class="${v === 0 ? 'timing-axis' : 'timing-limit'}" d="M${left - 6} ${y(v)}H${right}"/>
    <text x="${left - 12}" y="${y(v) + 5}" text-anchor="end">${v}</text>`).join('');
  const curve = scan.curve.filter(p => p.us < span);
  const end = scan.supplyV * (1 - Math.exp(-span / scan.tauUs));
  const highLabel = end < 2.95 ? top + 17 : y(2.37);
  const points = [...curve, { us: span, volts: end }].map(p => `${x(p.us)},${y(p.volts)}`).join(' ');
  return {
    span, left, right,
    markup: `
      <rect x="${left}" y="${y(scan.highV)}" width="${right - left}" height="${y(scan.lowV) - y(scan.highV)}" fill="#ebe9e2"/>
      ${marks.join('')}
      ${axis}
      <text x="${left - 12}" y="17" text-anchor="end">V</text>
      <text x="${right}" y="17" text-anchor="end">µs</text>
      <text x="${right - 8}" y="${highLabel}" text-anchor="end">高</text>
      <text x="${right - 8}" y="${y(1.65) + 5}" text-anchor="end">不确定</text>
      <text x="${right - 8}" y="${y(0.58) + 5}" text-anchor="end">低</text>
      <polyline class="timing-trace" points="${points}"/>
      <path class="timing-guide" d="M${left} ${point}H${cursor}"/>
      <path class="timing-cursor" d="M${cursor} ${top - 8}V${bottom + 6}"/>
      <path fill="#e74414" d="M${cursor - 7} ${top - 12}h14l-7 9Z"/>
      <text class="timing-sample" x="${label}" y="17" text-anchor="middle">${scan.elapsedUs} µs</text>
      <circle cx="${cursor}" cy="${point}" r="8" fill="#e74414" stroke="#f5f4f0" stroke-width="3"/>`,
  };
}

function records(scan, title) {
  function row(name, data) {
    const cells = data.map(reading => {
      const digits = Array.from(reading, value => {
        const style = value === '0' || value === '?' ? 'timing-alert' : '';
        return `<span class="${style}" aria-label="${levels[value]}">${value}</span>`;
      });
      return `<td>${digits.join('')}</td>`;
    });
    return `<tr><th scope="row">${name}</th>${cells.join('')}</tr>`;
  }
  return `<table>
    <caption>${title} <span>等待 ${scan.gapUs} µs，${scan.tauUs / 10} nF</span></caption>
    <thead><tr><th scope="col">拉低</th><th scope="col">1 号</th><th scope="col">2 号</th><th scope="col">3 号</th><th scope="col">4 号</th></tr></thead>
    <tbody>${row('正扫', scan.forward)}${row('反扫', scan.reverse)}</tbody>
  </table>`;
}

export function mountTiming(root) {
  const view = document.createElement('div');
  view.className = 'timing';
  view.innerHTML = `
    <div class="timing-heading">
      <div>
        <h1>没接线，怎么会报导通？</h1>
        <p>仿真中四针互不相连。每针上拉 10&nbsp;kΩ，拉低 20&nbsp;µs，拉低后 2&nbsp;µs 采样。</p>
      </div>
      <div class="timing-presets">
        <button type="button" data-gap="0" title="1 nF，无等待">复现误报</button>
        <button type="button" data-gap="12" title="1 nF，等待 12 µs">等待 12 µs</button>
      </div>
    </div>
    <div class="timing-experiment">
      <div class="timing-reading">
        <h2>拉低 2&nbsp;号针，读取 1&nbsp;号针</h2>
        <div class="timing-voltage"><output></output> <span>V</span></div>
        <p class="timing-explanation"></p>
      </div>
      <div class="timing-scope">
        <svg role="img" class="timing-plot" xmlns="http://www.w3.org/2000/svg"></svg>
        <div class="timing-controls">
          <label>
            <span>释放后等待 <output class="timing-wait"></output></span>
            <input type="range" min="0" max="32" step="1" value="0">
          </label>
          <label>
            <span>每针电容 <output class="timing-cap"></output></span>
            <input type="range" min="0.5" max="4" step="0.5" value="1">
          </label>
        </div>
      </div>
    </div>
    <div class="timing-results">
      <h2>逐针记录</h2>
      <p class="timing-report" role="status"></p>
      <p class="timing-key">每串读数依次对应 1 至 4 号针。0 为低，1 为高，? 表示不确定，- 为驱动针。</p>
      <div class="timing-records"></div>
    </div>`;
  root.replaceChildren(view);

  const find = selector => view.querySelector(selector);
  const [wait, cap] = view.querySelectorAll('input');
  const presets = view.querySelectorAll('button');
  const plot = find('.timing-plot');
  const baseline = simulateScan({ groups });
  const events = new AbortController();
  const listen = (element, name, action) => element.addEventListener(name, action, { signal: events.signal });
  let scan, scale;

  function draw() {
    const { width, height } = plot.getBoundingClientRect();
    if (width < 120 || height < 100) return;
    scale = trace(scan, width, height);
    plot.setAttribute('viewBox', `0 0 ${width} ${height}`);
    plot.setAttribute('aria-label', `1 号针释放后的电压回升曲线，${scan.elapsedUs} 微秒处采样，电压 ${scan.previousV.toFixed(3)} 伏。拖动游标或调节等待时间。`);
    plot.innerHTML = scale.markup;
  }

  function update() {
    const gapUs = Number(wait.value);
    const capNf = Number(cap.value);
    scan = simulateScan({ groups, gapUs, capNf });
    const audit = auditScan(scan);
    const reading = scan.forward[1][0];
    find('.timing-voltage output').textContent = scan.previousV.toFixed(3);
    find('.timing-voltage').classList.toggle('timing-alert', reading !== '1');
    find('.timing-explanation').textContent = {
      '0': `1 号针释放 ${scan.elapsedUs}\u00a0µs 后，电压仍低于 1.155\u00a0V。反扫时两针换位，合并两轮就会误报导通。拖动橙色游标，试着多等一会儿。`,
      '?': '电压落在 1.155\u00a0V 和 2.145\u00a0V 之间，读数不确定。向右拖动游标，观察电压何时回到高电平。',
      '1': '电压已达到高电平，反扫时也能读到高。试着增大每针电容，看同样的等待时间是否还够用。',
    }[reading];
    const pairs = audit.merged.map(pair => pair.join(' 和 ')).join('、');
    const report = find('.timing-report');
    report.textContent = audit.valid ? '两轮一致，未检出导通。' : audit.issueCounts.unknown
      ? '存在不确定读数，暂不判定导通。'
      : `合并两轮低电平会误报 ${pairs} 号针导通。正反扫读数有矛盾，暂不判定导通。`;
    find('.timing-wait').textContent = `${gapUs} µs`;
    find('.timing-cap').textContent = `${capNf} nF`;
    for (const input of [wait, cap]) {
      const fraction = (input.value - input.min) / (input.max - input.min);
      input.style.setProperty('--position', `${fraction * 100}%`);
      input.setAttribute('aria-valuetext', `${input.value} ${input === wait ? '微秒' : '纳法'}`);
    }
    for (const button of presets) {
      button.setAttribute('aria-pressed', String(capNf === 1 && gapUs === Number(button.dataset.gap)));
    }
    const isInitial = gapUs === 0 && capNf === 1;
    find('.timing-records').innerHTML = isInitial
      ? records(scan, '当前')
      : records(baseline, '初始') + records(scan, '当前');
    draw();
  }

  for (const input of [wait, cap]) listen(input, 'input', update);
  for (const button of presets) {
    listen(button, 'click', () => {
      wait.value = button.dataset.gap;
      cap.value = '1';
      update();
    });
  }

  function moveCursor(event) {
    const pixel = event.clientX - plot.getBoundingClientRect().left - scale.left;
    const elapsed = pixel / (scale.right - scale.left) * scale.span;
    wait.value = String(Math.round(elapsed - scan.sampleUs));
    update();
  }
  listen(plot, 'pointerdown', event => {
    if (!scale || !event.isPrimary || event.button !== 0) return;
    plot.setPointerCapture(event.pointerId);
    moveCursor(event);
  });
  listen(plot, 'pointermove', event => {
    if (plot.hasPointerCapture(event.pointerId)) moveCursor(event);
  });
  const resize = new ResizeObserver(draw);
  update();
  resize.observe(plot);
  return () => {
    events.abort();
    resize.disconnect();
    view.remove();
  };
}
