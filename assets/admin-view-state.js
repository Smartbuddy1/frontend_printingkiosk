/* DOM-only continuity for admin refreshes. Never stores form values or credentials. */
window.AdminViewState = {
  nodeKey(element) {
    if (element.id) return element.id;
    const field = element.getAttribute?.('data-editor-field');
    return field ? 'editor-field:' + field : undefined;
  },
  capture(root) {
    const scroll = [...root.querySelectorAll('*')]
      .filter(el => el.scrollTop || el.scrollLeft)
      .map(el => [el, el.scrollTop, el.scrollLeft]);
    const focused = root.contains(document.activeElement) ? document.activeElement : null;
    const selection = focused && /^(INPUT|TEXTAREA)$/.test(focused.tagName)
      ? [focused.selectionStart, focused.selectionEnd, focused.selectionDirection] : null;
    return () => {
      for (const [el, top, left] of scroll) if (el.isConnected) { el.scrollTop = top; el.scrollLeft = left; }
      if (focused?.isConnected && !focused.disabled) {
        if (document.activeElement !== focused) focused.focus({preventScroll:true});
        if (selection && selection[0] !== null) focused.setSelectionRange(...selection);
      }
    };
  }
};
