// Text areas start one line tall and grow as the user types or presses Enter.
// Browsers with CSS `field-sizing: content` do this on their own (see fields.css); this covers
// the rest by matching each text area's height to its content.

const maxHeight = 320;

function fit(area: HTMLTextAreaElement) {
  area.rows = 1;
  area.style.height = 'auto';
  const border = area.offsetHeight - area.clientHeight;
  area.style.height = Math.min(area.scrollHeight + border, maxHeight) + 'px';
}

function fitWithin(node: Node) {
  if (node instanceof HTMLTextAreaElement) fit(node);
  else if (node instanceof HTMLElement) node.querySelectorAll('textarea').forEach(fit);
}

export function installTextareaAutosize() {
  if (typeof CSS !== 'undefined' && CSS.supports('field-sizing', 'content')) return;
  document.addEventListener('input', (event) => {
    if (event.target instanceof HTMLTextAreaElement) fit(event.target);
  });
  // Size text areas that appear with a value already filled in (opening an edit form).
  new MutationObserver((changes) => {
    for (const change of changes) change.addedNodes.forEach(fitWithin);
  }).observe(document.body, { childList: true, subtree: true });
  // Values set by the app (not typed) are measured when the field is focused.
  document.addEventListener('focusin', (event) => {
    if (event.target instanceof HTMLTextAreaElement) fit(event.target);
  });
}
