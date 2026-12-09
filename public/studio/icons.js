// Small line icons share one stroke weight across the transport and notebook controls.
const paths = {
  wave: "M3 10v4m4-8v12m5-16v20m5-16v12m4-8v4",
  sliders: "M3 6h5m5 0h8M3 12h11m5 0h2M3 18h3m5 0h10M9 4v4m6 2v4m-7 2v4",
  archive: "M3 4h18v4H3zM5 8v12h14V8m-10 4h6",
  book: "M3 4q5-1 9 2 4-3 9-2v14q-5-1-9 2-4-3-9-2zM12 6v14",
  play: "M7 4l13 8-13 8z",
  pause: "M8 5v14m8-14v14",
  stop: "M6 6h12v12H6z",
  mic: "M9 6a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0zM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8",
  globe:
    "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0zM2 12h20m-10-10c-6 5-6 15 0 20 6-5 6-15 0-20z",
  down: "M6 9l6 6 6-6",
  file: "M5 2h9l5 5v15H5zM14 2v6h5M8 13h8m-8 4h6",
  copy: "M8 8h12v13H8zM4 16H3V3h12v2",
  save: "M3 3h15l3 3v15H3zM7 3v6h10V3M7 21v-8h10v8",
  search: "M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0zM15 15l7 7",
  tape: "M2 4h20v16H2zM9 10a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM5 20l2-4h10l2 4",
  download: "M12 2v13m-5-5 5 5 5-5M4 16v5h16v-5",
  x: "m5 5 14 14M19 5 5 19",
};
export function icon(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  for (const [k, v] of Object.entries({
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    "stroke-width": "1.7",
    "aria-hidden": "true",
  }))
    svg.setAttribute(k, v);
  const path = document.createElementNS(svg.namespaceURI, "path");
  path.setAttribute("d", paths[name]);
  svg.append(path);
  return svg;
}
