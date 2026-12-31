'use strict';
(() => {
  try {
    const raw = localStorage.getItem('toolindex:a11y:v1');
    if (!raw) return;
    const s = JSON.parse(raw);
    const d = document.documentElement.dataset;
    if (s.contrast === 'high-light' || s.contrast === 'high-dark') d.a11yContrast = s.contrast;
    if (s.cvd === 'rg' || s.cvd === 'by') d.a11yCvd = s.cvd;
    if (s.scale === '115' || s.scale === '130' || s.scale === '150') d.a11yScale = s.scale;
    if (s.simple) d.a11ySimple = '1';
    if (s.kbd) d.a11yKbd = '1';
    if (s.kbd && s.charKeys !== false) d.a11yCharKeys = '1';
  } catch {}
})();
