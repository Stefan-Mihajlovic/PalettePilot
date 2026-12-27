// Keep native option lists as the source of form data. Only custom controls are interactive.
const dropdowns = (() => {
  const controls = new WeakMap();
  let active = null;
  let serial = 0;

  function close() {
    if (!active) return;
    const { trigger, list } = active;
    trigger.setAttribute('aria-expanded', 'false');
    trigger.removeAttribute('aria-activedescendant');
    list.hidePopover();
    active = null;
  }

  function install(select) {
    const id = 'options-' + ++serial;
    const name =
      select.getAttribute('aria-label') || select.labels[0]?.firstChild?.textContent.trim() || 'Choose';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'dropdown';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', id);
    trigger.innerHTML =
      '<span></span><svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>';
    const list = document.createElement('div');
    list.popover = 'manual';
    list.id = id;
    list.className = 'dropdown-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', name);
    select.hidden = true;
    select.tabIndex = -1;
    select.after(trigger, list);
    let index = -1,
      search = '',
      lastKey = 0;

    function sync() {
      const label = select.selectedOptions[0]?.label || 'Choose';
      trigger.firstElementChild.textContent = label;
      trigger.setAttribute('aria-label', name + ', ' + label);
      trigger.disabled = select.disabled || !select.length;
      if (active?.trigger === trigger) close();
    }
    function highlight(next, scroll = true) {
      if (next < 0 || !select.options[next] || select.options[next].disabled) return;
      list.children[index]?.classList.remove('highlight');
      index = next;
      const item = list.children[index];
      item.classList.add('highlight');
      trigger.setAttribute('aria-activedescendant', item.id);
      if (scroll) {
        const top = item.offsetTop,
          bottom = top + item.offsetHeight;
        if (top < list.scrollTop) list.scrollTop = top;
        else if (bottom > list.scrollTop + list.clientHeight) list.scrollTop = bottom - list.clientHeight;
      }
    }
    function choose(next) {
      if (!select.options[next] || select.options[next].disabled) return;
      close();
      trigger.focus({ preventScroll: true });
      if (select.selectedIndex === next) return;
      select.selectedIndex = next;
      select.dispatchEvent(new Event('input', { bubbles: true }));
      select.dispatchEvent(new Event('change', { bubbles: true }));
      sync();
    }
    function open() {
      close();
      list.replaceChildren(
        ...Array.from(select.options, (option, i) => {
          const item = document.createElement('div');
          item.id = id + '-' + i;
          item.setAttribute('role', 'option');
          item.setAttribute('aria-selected', String(option.selected));
          item.setAttribute('aria-disabled', String(option.disabled));
          item.textContent = option.label;
          item.onpointermove = () => highlight(i, false);
          item.onclick = () => choose(i);
          return item;
        }),
      );
      active = { trigger, list, top: trigger.getBoundingClientRect().top };
      trigger.setAttribute('aria-expanded', 'true');
      const box = trigger.getBoundingClientRect();
      const bounds = select.closest('.app-shell,.panel').getBoundingClientRect();
      const left = Math.max(bounds.left, 0) + 10,
        right = Math.min(bounds.right, innerWidth) - 10;
      const below = Math.min(bounds.bottom, innerHeight) - box.bottom - 14;
      const above = box.top - Math.max(bounds.top, 0) - 14;
      list.style.minWidth = Math.min(right - left, Math.max(132, box.width)) + 'px';
      list.style.maxWidth = right - left + 'px';
      list.style.maxHeight = Math.min(245, Math.max(below, above)) + 'px';
      list.style.left = '0px';
      list.style.top = '0px';
      list.showPopover();
      list.style.left = Math.max(left, Math.min(box.left, right - list.offsetWidth)) + 'px';
      const upwards = list.offsetHeight > below && above > below;
      list.classList.toggle('opens-up', upwards);
      list.style.top = (upwards ? box.top - list.offsetHeight - 5 : box.bottom + 5) + 'px';
      highlight(select.selectedIndex);
    }

    trigger.onclick = () => (active?.trigger === trigger ? close() : open());
    list.onpointerdown = (e) => {
      if (e.pointerType === 'mouse') e.preventDefault();
    };
    trigger.onkeydown = (e) => {
      const expanded = active?.trigger === trigger;
      if (e.key === 'Tab') {
        if (expanded) close();
        return;
      }
      if (e.key === 'Escape' && expanded) {
        e.preventDefault();
        e.stopPropagation();
        close();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (expanded) choose(index);
        else open();
        return;
      }
      const arrows = ['ArrowDown', 'ArrowUp', 'Home', 'End'];
      if (!arrows.includes(e.key) && e.key.length !== 1) return;
      e.preventDefault();
      if (!expanded) open();
      const enabled = Array.from(select.options).filter((option) => !option.disabled);
      if (!enabled.length) return;
      if (e.key.length === 1) {
        const now = performance.now();
        search = (now - lastKey < 650 ? search : '') + e.key.toLowerCase();
        lastKey = now;
        const match = enabled.find((o) => o.label.toLowerCase().startsWith(search));
        if (match) highlight(match.index);
        return;
      }
      let next = enabled.indexOf(select.options[index]);
      if (e.key === 'Home') next = 0;
      if (e.key === 'End') next = enabled.length - 1;
      if (e.key === 'ArrowDown') next++;
      if (e.key === 'ArrowUp') next--;
      highlight(enabled[Math.max(0, Math.min(enabled.length - 1, next))].index);
    };
    controls.set(select, sync);
    select.addEventListener('change', sync);
    new MutationObserver(sync).observe(select, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['disabled', 'selected', 'label'],
    });
    sync();
  }
  const outside = (e) => {
    if (active && !active.list.contains(e.target) && !active.trigger.contains(e.target)) close();
  };
  document.addEventListener('pointerdown', outside, true);
  document.addEventListener('focusin', outside);
  document.addEventListener(
    'scroll',
    (e) => {
      if (
        active &&
        e.target !== active.list &&
        Math.abs(active.trigger.getBoundingClientRect().top - active.top) > 1
      )
        close();
    },
    true,
  );
  window.addEventListener('resize', close);
  window.addEventListener('blur', close);
  return {
    init(root = document) {
      root.querySelectorAll('select').forEach((s) => {
        if (!controls.has(s)) install(s);
      });
    },
    sync(select) {
      controls.get(select)?.();
    },
    close,
  };
})();
