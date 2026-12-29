// Leaves two themes in the menu: Light and Night (mdBook's "navy").
// Hazard: mdBook looks up every theme button by id, so the others are hidden
// inside another entry rather than removed.
(() => {
  const button = (id) => document.getElementById(`mdbook-theme-${id}`);
  const night = button('navy');
  if (!night) return;
  night.textContent = 'Night';
  for (const id of ['rust', 'coal', 'ayu']) {
    const other = button(id);
    if (!other) continue;
    const entry = other.parentElement;
    other.hidden = true;
    night.after(other);
    entry.remove();
  }
})();
