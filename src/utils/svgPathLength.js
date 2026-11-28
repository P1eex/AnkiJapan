// src/utils/svgPathLength.js
const COMMAND_RE = /([MmLlHhVvCcSsQqTtAaZz])|(-?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/g;
const ARITY = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const CUBIC_N = 48, QUAD_N = 32, ARC_N = 48;

function tokenize(d) {
  const out = [];
  let m;
  COMMAND_RE.lastIndex = 0;
  while ((m = COMMAND_RE.exec(d)) !== null) out.push(m[1] !== undefined ? m[1] : parseFloat(m[2]));
  return out;
}
const dist = (x1, y1, x2, y2) => Math.hypot(x2 - x1, y2 - y1);

function cubicLen(x0, y0, x1, y1, x2, y2, x3, y3) {
  let l = 0, px = x0, py = y0;
  for (let k = 1; k <= CUBIC_N; k++) {
    const t = k / CUBIC_N, u = 1 - t;
    const x = u*u*u*x0 + 3*u*u*t*x1 + 3*u*t*t*x2 + t*t*t*x3;
    const y = u*u*u*y0 + 3*u*u*t*y1 + 3*u*t*t*y2 + t*t*t*y3;
    l += dist(px, py, x, y); px = x; py = y;
  }
  return l;
}
function quadLen(x0, y0, x1, y1, x2, y2) {
  let l = 0, px = x0, py = y0;
  for (let k = 1; k <= QUAD_N; k++) {
    const t = k / QUAD_N, u = 1 - t;
    const x = u*u*x0 + 2*u*t*x1 + t*t*x2;
    const y = u*u*y0 + 2*u*t*y1 + t*t*y2;
    l += dist(px, py, x, y); px = x; py = y;
  }
  return l;
}
function arcLen(x1, y1, rxIn, ryIn, phiDeg, fa, fs, x2, y2) {
  let rx = Math.abs(rxIn), ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return dist(x1, y1, x2, y2);
  const phi = (phiDeg * Math.PI) / 180, cosP = Math.cos(phi), sinP = Math.sin(phi);
  const dx = (x1 - x2) / 2, dy = (y1 - y2) / 2;
  const x1p = cosP * dx + sinP * dy, y1p = -sinP * dx + cosP * dy;
  const lam = (x1p*x1p)/(rx*rx) + (y1p*y1p)/(ry*ry);
  if (lam > 1) { const s = Math.sqrt(lam); rx *= s; ry *= s; }
  const sign = fa !== fs ? 1 : -1, rx2 = rx*rx, ry2 = ry*ry;
  const num = rx2*ry2 - rx2*y1p*y1p - ry2*x1p*x1p;
  const den = rx2*y1p*y1p + ry2*x1p*x1p;
  const co = den === 0 ? 0 : sign * Math.sqrt(Math.max(0, num / den));
  const cxp = (co * rx * y1p) / ry, cyp = (-co * ry * x1p) / rx;
  const cx = cosP*cxp - sinP*cyp + (x1+x2)/2, cy = sinP*cxp + cosP*cyp + (y1+y2)/2;
  const ang = (ux, uy, vx, vy) => {
    const d = Math.sqrt((ux*ux+uy*uy)*(vx*vx+vy*vy));
    if (d === 0) return 0;
    let c = (ux*vx+uy*vy)/d; c = Math.max(-1, Math.min(1, c));
    const a = Math.acos(c);
    return ux*vy - uy*vx < 0 ? -a : a;
  };
  const u1 = (x1p-cxp)/rx, v1 = (y1p-cyp)/ry, u2 = (-x1p-cxp)/rx, v2 = (-y1p-cyp)/ry;
  const theta1 = ang(1, 0, u1, v1);
  let dtheta = ang(u1, v1, u2, v2);
  if (!fs && dtheta > 0) dtheta -= 2*Math.PI;
  if (fs && dtheta < 0) dtheta += 2*Math.PI;
  let l = 0, px = x1, py = y1;
  for (let k = 1; k <= ARC_N; k++) {
    const t = theta1 + (dtheta*k)/ARC_N, ct = Math.cos(t), st = Math.sin(t);
    const ex = cx + rx*ct*cosP - ry*st*sinP, ey = cy + rx*ct*sinP + ry*st*cosP;
    l += dist(px, py, ex, ey); px = ex; py = ey;
  }
  return l;
}

export function svgPathLength(d) {
  if (!d || typeof d !== 'string') return 0;
  const t = tokenize(d);
  let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0, cx = null, cy = null, qx = null, qy = null, len = 0;
  while (i < t.length) {
    if (typeof t[i] === 'string') {
      cmd = t[i]; i++;
      if (cmd === 'Z' || cmd === 'z') { len += dist(x, y, sx, sy); x = sx; y = sy; cx = cy = qx = qy = null; continue; }
    } else if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    else if (cmd === 'Z' || cmd === 'z') break;
    if (!cmd) break;
    const up = cmd.toUpperCase(), rel = cmd !== up, arity = ARITY[up];
    if (arity === undefined) break;
    const a = t.slice(i, i + arity);
    if (a.length < arity || a.some(v => typeof v !== 'number' || !Number.isFinite(v))) break;
    i += arity;
    const ox = rel ? x : 0, oy = rel ? y : 0;
    switch (up) {
      case 'M': x = a[0]+ox; y = a[1]+oy; sx = x; sy = y; cx = cy = qx = qy = null; break;
      case 'L': { const nx = a[0]+ox, ny = a[1]+oy; len += dist(x, y, nx, ny); x = nx; y = ny; cx = cy = qx = qy = null; break; }
      case 'H': { const nx = a[0]+ox; len += dist(x, y, nx, y); x = nx; cx = cy = qx = qy = null; break; }
      case 'V': { const ny = a[0]+oy; len += dist(x, y, x, ny); y = ny; cx = cy = qx = qy = null; break; }
      case 'C': { const x1=a[0]+ox,y1=a[1]+oy,x2=a[2]+ox,y2=a[3]+oy,x3=a[4]+ox,y3=a[5]+oy; len += cubicLen(x,y,x1,y1,x2,y2,x3,y3); cx=x2;cy=y2;qx=qy=null;x=x3;y=y3; break; }
      case 'S': { const x1=cx!==null?2*x-cx:x,y1=cy!==null?2*y-cy:y,x2=a[0]+ox,y2=a[1]+oy,x3=a[2]+ox,y3=a[3]+oy; len += cubicLen(x,y,x1,y1,x2,y2,x3,y3); cx=x2;cy=y2;qx=qy=null;x=x3;y=y3; break; }
      case 'Q': { const x1=a[0]+ox,y1=a[1]+oy,x2=a[2]+ox,y2=a[3]+oy; len += quadLen(x,y,x1,y1,x2,y2); qx=x1;qy=y1;cx=cy=null;x=x2;y=y2; break; }
      case 'T': { const x1=qx!==null?2*x-qx:x,y1=qy!==null?2*y-qy:y,x2=a[0]+ox,y2=a[1]+oy; len += quadLen(x,y,x1,y1,x2,y2); qx=x1;qy=y1;cx=cy=null;x=x2;y=y2; break; }
      case 'A': { const nx=a[5]+ox,ny=a[6]+oy; len += arcLen(x,y,a[0],a[1],a[2],a[3],a[4],nx,ny); x=nx;y=ny;cx=cy=qx=qy=null; break; }
    }
  }
  return len;
}

export function strokeSubpaths(d) {
  if (!d || typeof d !== 'string') return [];
  const t = tokenize(d);
  const out = [];
  let cur = null;
  let i = 0, cmd = null, x = 0, y = 0, sx = 0, sy = 0, cx = null, cy = null, qx = null, qy = null;
  const emit = (s) => { if (cur) cur.push(s); };
  while (i < t.length) {
    if (typeof t[i] === 'string') {
      cmd = t[i]; i++;
      if (cmd === 'Z' || cmd === 'z') { emit('Z'); x = sx; y = sy; cx = cy = qx = qy = null; continue; }
    } else if (cmd === 'M') cmd = 'L';
    else if (cmd === 'm') cmd = 'l';
    else if (cmd === 'Z' || cmd === 'z') break;
    if (!cmd) break;
    const up = cmd.toUpperCase(), rel = cmd !== up, arity = ARITY[up];
    if (arity === undefined) break;
    const a = t.slice(i, i + arity);
    if (a.length < arity || a.some(v => typeof v !== 'number' || !Number.isFinite(v))) break;
    i += arity;
    const ox = rel ? x : 0, oy = rel ? y : 0;
    switch (up) {
      case 'M': {
        const nx = a[0]+ox, ny = a[1]+oy;
        cur = [`M${nx} ${ny}`]; out.push(cur);
        x = nx; y = ny; sx = nx; sy = ny; cx = cy = qx = qy = null;
        break;
      }
      case 'L': { const nx=a[0]+ox,ny=a[1]+oy; emit(`L${nx} ${ny}`); x=nx;y=ny;cx=cy=qx=qy=null; break; }
      case 'H': { const nx=a[0]+ox; emit(`L${nx} ${y}`); x=nx;cx=cy=qx=qy=null; break; }
      case 'V': { const ny=a[0]+oy; emit(`L${x} ${ny}`); y=ny;cx=cy=qx=qy=null; break; }
      case 'C': { const x1=a[0]+ox,y1=a[1]+oy,x2=a[2]+ox,y2=a[3]+oy,x3=a[4]+ox,y3=a[5]+oy; emit(`C${x1} ${y1} ${x2} ${y2} ${x3} ${y3}`); cx=x2;cy=y2;qx=qy=null;x=x3;y=y3; break; }
      case 'S': { const x1=cx!==null?2*x-cx:x,y1=cy!==null?2*y-cy:y,x2=a[0]+ox,y2=a[1]+oy,x3=a[2]+ox,y3=a[3]+oy; emit(`C${x1} ${y1} ${x2} ${y2} ${x3} ${y3}`); cx=x2;cy=y2;qx=qy=null;x=x3;y=y3; break; }
      case 'Q': { const x1=a[0]+ox,y1=a[1]+oy,x2=a[2]+ox,y2=a[3]+oy; emit(`Q${x1} ${y1} ${x2} ${y2}`); qx=x1;qy=y1;cx=cy=null;x=x2;y=y2; break; }
      case 'T': { const x1=qx!==null?2*x-qx:x,y1=qy!==null?2*y-qy:y,x2=a[0]+ox,y2=a[1]+oy; emit(`Q${x1} ${y1} ${x2} ${y2}`); qx=x1;qy=y1;cx=cy=null;x=x2;y=y2; break; }
      case 'A': { const nx=a[5]+ox,ny=a[6]+oy; emit(`A${a[0]} ${a[1]} ${a[2]} ${a[3]} ${a[4]} ${nx} ${ny}`); x=nx;y=ny;cx=cy=qx=qy=null; break; }
    }
  }
  return out.map(b => b.join(' ')).filter(s => s.length > 1);
}

export function svgPathStart(d) {
  if (!d) return null;
  const m = String(d).match(/[Mm]\s*(-?(?:\d+\.?\d*|\.\d+))[\s,]+(-?(?:\d+\.?\d*|\.\d+))/);
  if (!m) return null;
  const x = parseFloat(m[1]), y = parseFloat(m[2]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return { x, y };
}