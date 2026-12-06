export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    // Through the CSSOM: the deployed Content-Security-Policy (style-src 'self') blocks a style attribute set by setAttribute, not this.
    else if (key === "style") node.style.cssText = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child);
  return node;
}

/**
 * Markup built as text can't carry a style attribute: the deployed Content-Security-Policy (style-src 'self') drops it. It carries
 * data-css="…" instead, and this applies each one through the CSSOM, which the policy allows, to whatever is added under
 * root from now on (and to what is there already). Returns a function that stops watching.
 */
export function applyDataCss(root: Element): () => void {
  const apply = (n: Element): void => {
    if (n instanceof HTMLElement || n instanceof SVGElement) { if (n.dataset.css !== undefined) n.style.cssText = n.dataset.css; }
    for (const e of n.querySelectorAll<HTMLElement | SVGElement>("[data-css]")) e.style.cssText = e.dataset.css ?? "";
  };
  apply(root);
  const obs = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "attributes") { if (m.target instanceof Element) apply(m.target); continue; }
      for (const n of m.addedNodes) if (n instanceof Element) apply(n);
    }
  });
  obs.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-css"] });
  return () => obs.disconnect();
}

export function clear(node: HTMLElement): void {
  while (node.firstChild !== null) node.removeChild(node.firstChild);
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function svgIcon(paths: string, className: string): SVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.innerHTML = paths;
  return svg;
}
