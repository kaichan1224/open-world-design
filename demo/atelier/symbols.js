// Small inline line drawings, shared by the inspector and the viewfinder.
const paths = {
  slate:'M3 9h18v12H3zM3 9 2 5l17-3 1 4-17 3m4-5 2 4m4-5 2 4M10 12l5 3-5 3z',
  strand:'M4 3c11 6-8 12 5 18M9 3c11 6-8 12 5 18M14 3c11 6-8 12 5 18',
  cinema:'M3 10V5h6m6 0h6v5m0 4v5h-6m-6 0H3v-5m7-5 5 3-5 3Z',
  rewind:'M4 5v14M20 5 9 12l11 7Z',
  stepBack:'M5 5v14m14-14-10 7 10 7Z',
  stepForward:'M19 5v14M5 5l10 7-10 7Z',
  play:'M6 4l13 8-13 8Z',pause:'M7 5v14m10-14v14',
  loop:'M17 3l4 4-4 4m4-4H7a4 4 0 0 0-4 4m4 10-4-4 4-4m-4 4h14a4 4 0 0 0 4-4',
  caption:'M2 5h20v14H2zM5 12h2m3 0h9M5 15h6m3 0h5',
  wind:'M2 8h10a3 3 0 1 0-3-3M4 12h15a3 3 0 1 0-3-3M2 16h10a3 3 0 1 1-3 3',
  mark: 'M2 13 12 7l10 6V9L12 3 2 9Zm0 8 10-6 10 6v-4l-10-6-10 6Z',
  back: 'M15 5 8 12l7 7',
  light: 'M4 12H2m20 0h-2M12 2v2m0 16v2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5M7 12a5 5 0 1 0 10 0 5 5 0 0 0-10 0',
  sunset: 'M2 16h20M6 20h12M7 16a5 5 0 0 1 10 0M2 12h1.5M6 7l1 1m5-4v2m5 2 1-1m2.5 5H22',
  night: 'M10 3A9 9 0 1 0 21 14 8.5 8.5 0 0 1 10 3Zm7 0v5m-2.5-2.5h5',
  camera: 'M3 7h4l1.6-3h6.8L17 7h4a1 1 0 0 1 1 1v11a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Zm5 6a4 4 0 1 0 8 0 4 4 0 0 0-8 0',
  undo: 'M9 5 3 10l6 5M3 10h12a6 6 0 0 1 6 6v3',
  redo: 'm15 5 6 5-6 5m6-5H9a6 6 0 0 0-6 6v3',
  reset: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 2 8',
  compare:'M12 2v20M8 5H3v14h5m8-14h5v14h-5',
  code: 'M6 7 1 12l5 5M18 7l5 5-5 5M14.5 4l-5 16',
  check: 'M4 12l5 5L20 6',
  close: 'M5 5l14 14M19 5 5 19',
  download: 'M12 2v13m-5-5 5 5 5-5M4 16v4h16v-4',
  copy: 'M9 8h11v13H9ZM5 16H4V3h11v1',
  head: 'M7 11V8a5 5 0 1 1 10 0v3h1v2l-2 1-1 2a4 4 0 0 1-6 0l-1-2-2-1v-2ZM8 16v3l-3 2m11-5v3l3 2',
  front: 'M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5m5-3a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  orbit: 'M7 9c-3 1-5 2-5 4 0 2 4 4 10 4m5-8c3 1 5 2 5 4 0 1-1 2-2.5 2.8M10 14l3 3-3 3M12 3v7',
  zoom: 'M3 10a7 7 0 1 0 14 0 7 7 0 0 0-14 0m12 5 6 6M7 10h6m-3-3v6',
  bust:'M8 7a4 4 0 1 1 8 0v1a4 4 0 0 1-8 0ZM4 21v-3q1-3 6-3h4q5 0 6 3v3H4',
  body:'M10 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M6 14l1-4c.5-2 9.5-2 10 0l1 4m-8-3-.5 10M14 11l.5 10M10 15h4',
  shuffle:'M3 6h3c5 0 7 12 12 12h3m-3-3 3 3-3 3M3 18h3q2 0 3.4-2.5m5-7C16 6 17 6 18 6h3m-3-3 3 3-3 3',
  grid: 'M3 3h7v7H3Zm11 0h7v7h-7ZM3 14h7v7H3Zm11 0h7v7h-7Z',
  outline:'M5 10C5 5 7 2 12 2s7 3 7 8l-1 6c-1 2-4 5-6 5s-5-3-6-5Zm4-1h.5m5 0h.5m-4 6h2',
  eye: 'M2 12q10-14 20 0-10 14-20 0Zm7 0a3 3 0 1 0 6 0 3 3 0 0 0-6 0',
  profile:'M7 21v-4Q0 5 11 3q6 0 6 6l3 4-3 1 0 3q0 2-3 2h-2v2M13 10h.5',
  coat:'M9 3Q12 9 15 3l4 2 3 6-4 2-1-2v10H7V11l-1 2-4-2 3-6Z',
  smile: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0m6 2q4 5 8 0M8 9h1m6 0h1'
};
export function symbol(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  path.setAttribute('d',paths[name]);
  svg.append(path);
  return svg;
}
