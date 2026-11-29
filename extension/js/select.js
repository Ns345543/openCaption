/*
 * select.js — Theme-aware custom dropdown overlay replacing OS-native <select> popups.
 *
 * Keeps every native <select> element in the DOM with its id, options, .value,
 * .disabled, and change listeners untouched while presenting a custom trigger and
 * body-portaled listbox styled with active theme tokens, rounded corners, and
 * Liquid Glass blur.
 */
var SelectUI = (function () {
  'use strict';

  var MENU_ID = 'openCaptionSelectMenu';
  var ENHANCED_FLAG = 'selEnhanced';
  var CHEV_SVG =
    '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">' +
    '<path d="M2.5 4.25L6 7.75L9.5 4.25" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="square" stroke-linejoin="miter"/>' +
    '</svg>';
  var CHECK_SVG =
    '<svg viewBox="0 0 12 12" width="11" height="11" aria-hidden="true" focusable="false">' +
    '<path d="M2.2 6.3L4.9 9L9.8 3.2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="square" stroke-linejoin="miter"/>' +
    '</svg>';

  var protoValueDesc = (typeof HTMLSelectElement !== 'undefined')
    ? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')
    : null;
  var protoIndexDesc = (typeof HTMLSelectElement !== 'undefined')
    ? Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'selectedIndex')
    : null;

  var menuEl = null;
  var activeSel = null;
  var activeWrap = null;
  var activeTrigger = null;
  var optButtons = [];
  var activeIdx = -1;
  var typeBuf = '';
  var typeTimer = null;
  var globalsBound = false;

  function ensureMenu() {
    if (menuEl && menuEl.parentNode) return menuEl;
    menuEl = document.getElementById(MENU_ID);
    if (!menuEl) {
      menuEl = document.createElement('div');
      menuEl.id = MENU_ID;
      menuEl.className = 'sel-menu hidden';
      menuEl.setAttribute('role', 'listbox');
      document.body.appendChild(menuEl);
    }
    return menuEl;
  }

  function clearTypeBuffer() {
    typeBuf = '';
    if (typeTimer) {
      clearTimeout(typeTimer);
      typeTimer = null;
    }
  }

  function findLabelText(sel) {
    var explicit = sel.getAttribute('aria-label');
    if (explicit) return explicit;
    var label = sel.closest ? sel.closest('label.field') : sel.parentNode;
    if (!label) return '';
    var span = label.querySelector ? label.querySelector('span') : null;
    return span ? String(span.textContent || '').trim() : '';
  }

  function getSelectedOption(sel) {
    if (!sel || !sel.options || !sel.options.length) return null;
    var idx = sel.selectedIndex;
    if (idx >= 0 && idx < sel.options.length) return sel.options[idx];
    for (var i = 0; i < sel.options.length; i++) {
      if (sel.options[i].selected) return sel.options[i];
    }
    return sel.options[0];
  }

  function sync(sel) {
    if (!sel || !sel._selUi) return;
    var ui = sel._selUi;
    var opt = getSelectedOption(sel);
    var label = opt ? String(opt.textContent || opt.label || '') : '—';
    ui.valEl.textContent = label || '—';
    ui.trigger.classList.toggle('is-empty', !opt || !label);
    ui.trigger.disabled = !!sel.disabled;
    ui.wrap.classList.toggle('is-disabled', !!sel.disabled);
    if (sel.title) ui.trigger.title = sel.title;
    else if (opt && opt.title) ui.trigger.title = opt.title;
    else ui.trigger.removeAttribute('title');

    if (activeSel === sel) {
      if (sel.disabled || !sel.options || !sel.options.length) {
        closeMenu(false);
      } else {
        renderOptions(sel);
        positionMenu();
      }
    }
  }

  function setActiveIndex(idx, scrollIntoViewFlag) {
    activeIdx = idx;
    for (var i = 0; i < optButtons.length; i++) {
      var on = i === idx;
      optButtons[i].classList.toggle('is-active', on);
    }
    if (activeTrigger) {
      if (idx >= 0 && optButtons[idx]) {
        activeTrigger.setAttribute('aria-activedescendant', optButtons[idx].id);
      } else {
        activeTrigger.removeAttribute('aria-activedescendant');
      }
    }
    if (scrollIntoViewFlag && idx >= 0 && optButtons[idx] && optButtons[idx].scrollIntoView) {
      try {
        optButtons[idx].scrollIntoView({ block: 'nearest' });
      } catch (eScroll) {
        optButtons[idx].scrollIntoView(false);
      }
    }
  }

  function firstEnabledIndex(sel) {
    if (!sel || !sel.options) return -1;
    for (var i = 0; i < sel.options.length; i++) {
      if (!sel.options[i].disabled) return i;
    }
    return -1;
  }

  function lastEnabledIndex(sel) {
    if (!sel || !sel.options) return -1;
    for (var i = sel.options.length - 1; i >= 0; i--) {
      if (!sel.options[i].disabled) return i;
    }
    return -1;
  }

  function nextEnabledIndex(sel, from, delta) {
    if (!sel || !sel.options || !sel.options.length) return -1;
    var len = sel.options.length;
    var i = from;
    if (i < 0 || i >= len) i = delta > 0 ? -1 : len;
    while (true) {
      i += delta;
      if (i < 0 || i >= len) return from >= 0 && from < len && !sel.options[from].disabled ? from : -1;
      if (!sel.options[i].disabled) return i;
    }
  }

  function renderOptions(sel) {
    var m = ensureMenu();
    m.innerHTML = '';
    optButtons = [];
    m.classList.toggle('sel-compact', sel.classList.contains('cat-select'));

    var opts = sel.options || [];
    var selIdx = sel.selectedIndex;
    for (var i = 0; i < opts.length; i++) {
      var opt = opts[i];
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = MENU_ID + '-opt-' + i;
      btn.className = 'sel-opt';
      btn.setAttribute('role', 'option');
      btn.setAttribute('data-idx', String(i));
      btn.tabIndex = -1;

      var selected = i === selIdx;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
      if (opt.disabled) btn.disabled = true;

      var text = String(opt.textContent || opt.label || opt.value || '');
      var textSpan = document.createElement('span');
      textSpan.className = 'sel-opt-text';
      textSpan.textContent = text;
      btn.appendChild(textSpan);

      var checkSpan = document.createElement('span');
      checkSpan.className = 'sel-opt-check';
      checkSpan.innerHTML = CHECK_SVG;
      btn.appendChild(checkSpan);

      if (opt.title) btn.title = opt.title;

      (function (idx, isDisabled) {
        btn.addEventListener('mouseenter', function () {
          if (!isDisabled) setActiveIndex(idx, false);
        });
        btn.addEventListener('mousedown', function (e) {
          e.preventDefault();
        });
        btn.addEventListener('click', function (e) {
          e.preventDefault();
          e.stopPropagation();
          if (!isDisabled) commitOption(idx);
        });
      })(i, !!opt.disabled);

      m.appendChild(btn);
      optButtons.push(btn);
    }

    var startIdx = (selIdx >= 0 && opts[selIdx] && !opts[selIdx].disabled)
      ? selIdx
      : firstEnabledIndex(sel);
    setActiveIndex(startIdx, false);
  }

  function positionMenu() {
    if (!menuEl || !activeTrigger) return;
    var rect = activeTrigger.getBoundingClientRect();
    var vw = document.documentElement.clientWidth || window.innerWidth || 400;
    var vh = document.documentElement.clientHeight || window.innerHeight || 600;
    var pad = 8;
    var maxAllowedW = Math.max(110, vw - pad * 2);

    menuEl.classList.remove('is-up');
    menuEl.style.visibility = 'hidden';
    menuEl.style.left = '0px';
    menuEl.style.top = '0px';
    menuEl.style.maxHeight = '240px';
    menuEl.style.width = 'auto';
    menuEl.style.minWidth = Math.max(80, Math.round(rect.width)) + 'px';
    menuEl.style.maxWidth = maxAllowedW + 'px';

    var mw = menuEl.offsetWidth;
    if (mw > maxAllowedW) {
      mw = maxAllowedW;
      menuEl.style.width = mw + 'px';
    }
    var naturalH = Math.min(menuEl.scrollHeight, 240);

    var left = rect.left;
    if (left + mw > vw - pad) left = vw - pad - mw;
    if (left < pad) left = pad;

    var spaceBelow = vh - rect.bottom - pad - 4;
    var spaceAbove = rect.top - pad - 4;
    var openUp = spaceBelow < naturalH && spaceAbove > spaceBelow;
    var maxH = Math.max(72, Math.min(240, openUp ? spaceAbove : spaceBelow));
    menuEl.style.maxHeight = maxH + 'px';

    var finalH = Math.min(menuEl.scrollHeight, maxH);
    var top = openUp
      ? Math.max(pad, rect.top - 4 - finalH)
      : Math.min(vh - pad - finalH, rect.bottom + 4);

    menuEl.classList.toggle('is-up', openUp);
    menuEl.style.left = Math.round(left) + 'px';
    menuEl.style.top = Math.round(top) + 'px';
    menuEl.style.visibility = '';
  }

  function openMenu(sel, trigger, wrap, initialPos) {
    if (!sel || sel.disabled || !sel.options || !sel.options.length) return;
    if (activeSel && activeSel !== sel) closeMenu(false);

    activeSel = sel;
    activeTrigger = trigger;
    activeWrap = wrap;
    clearTypeBuffer();

    var m = ensureMenu();
    m.classList.remove('hidden');
    wrap.classList.add('is-open');
    trigger.setAttribute('aria-expanded', 'true');

    renderOptions(sel);
    positionMenu();

    var focusTarget = activeIdx;
    if (initialPos === 'first') focusTarget = firstEnabledIndex(sel);
    else if (initialPos === 'last') focusTarget = lastEnabledIndex(sel);
    setActiveIndex(focusTarget, true);
  }

  function closeMenu(restoreFocus) {
    clearTypeBuffer();
    var prevTrigger = activeTrigger;
    if (activeWrap) activeWrap.classList.remove('is-open');
    if (activeTrigger) {
      activeTrigger.setAttribute('aria-expanded', 'false');
      activeTrigger.removeAttribute('aria-activedescendant');
    }
    if (menuEl) {
      menuEl.classList.add('hidden');
      menuEl.classList.remove('is-up', 'sel-compact');
      menuEl.innerHTML = '';
    }
    activeSel = null;
    activeWrap = null;
    activeTrigger = null;
    optButtons = [];
    activeIdx = -1;
    if (restoreFocus && prevTrigger && prevTrigger.focus) {
      try { prevTrigger.focus(); } catch (eFocus) {}
    }
  }

  function commitOption(idx) {
    var sel = activeSel;
    if (!sel || !sel.options || idx < 0 || idx >= sel.options.length) return;
    var opt = sel.options[idx];
    if (!opt || opt.disabled) return;

    var prevIdx = sel.selectedIndex;
    if (protoIndexDesc && protoIndexDesc.set) protoIndexDesc.set.call(sel, idx);
    else sel.selectedIndex = idx;

    closeMenu(true);
    sync(sel);

    if (idx !== prevIdx) {
      try {
        sel.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (eIn) {}
      try {
        sel.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (eCh) {
        var evt = document.createEvent('Event');
        evt.initEvent('change', true, false);
        sel.dispatchEvent(evt);
      }
    }
  }

  function jumpByPrefix(ch) {
    if (!activeSel || !activeSel.options) return;
    typeBuf += ch.toLowerCase();
    if (typeTimer) clearTimeout(typeTimer);
    typeTimer = setTimeout(function () {
      typeBuf = '';
      typeTimer = null;
    }, 600);

    var opts = activeSel.options;
    var len = opts.length;
    var start = activeIdx >= 0 ? activeIdx : 0;
    for (var offset = 0; offset < len; offset++) {
      var idx = (start + offset) % len;
      if (opts[idx].disabled) continue;
      var text = String(opts[idx].textContent || opts[idx].label || '').trim().toLowerCase();
      if (text.indexOf(typeBuf) === 0) {
        setActiveIndex(idx, true);
        return;
      }
    }
  }

  function bindGlobalListeners() {
    if (globalsBound) return;
    globalsBound = true;

    document.addEventListener('mousedown', function (e) {
      if (!activeSel) return;
      var t = e.target;
      if (menuEl && (t === menuEl || menuEl.contains(t))) return;
      if (activeWrap && (t === activeWrap || activeWrap.contains(t))) return;
      closeMenu(false);
    });

    document.addEventListener('keydown', function (e) {
      if (!activeSel) return;
      var k = e.key;
      if (k === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (e.stopImmediatePropagation) e.stopImmediatePropagation();
        closeMenu(true);
        return;
      }
      if (k === 'Tab') {
        closeMenu(false);
        return;
      }
      if (k === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex(nextEnabledIndex(activeSel, activeIdx, 1), true);
        return;
      }
      if (k === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex(nextEnabledIndex(activeSel, activeIdx, -1), true);
        return;
      }
      if (k === 'Home') {
        e.preventDefault();
        setActiveIndex(firstEnabledIndex(activeSel), true);
        return;
      }
      if (k === 'End') {
        e.preventDefault();
        setActiveIndex(lastEnabledIndex(activeSel), true);
        return;
      }
      if (k === 'Enter' || k === ' ') {
        e.preventDefault();
        if (activeIdx >= 0) commitOption(activeIdx);
        else closeMenu(true);
        return;
      }
      if (k && k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        jumpByPrefix(k);
      }
    }, true);

    document.addEventListener('scroll', function (e) {
      if (!activeSel) return;
      var t = e.target;
      if (menuEl && (t === menuEl || menuEl.contains(t))) return;
      closeMenu(false);
    }, true);

    window.addEventListener('resize', function () {
      if (activeSel) closeMenu(false);
    });

    window.addEventListener('blur', function () {
      if (activeSel) closeMenu(false);
    });
  }

  function wrapProperty(sel, prop, desc) {
    if (!desc || !desc.get || !desc.set) return;
    try {
      Object.defineProperty(sel, prop, {
        configurable: true,
        enumerable: true,
        get: function () { return desc.get.call(this); },
        set: function (v) {
          desc.set.call(this, v);
          sync(sel);
        }
      });
    } catch (eProp) { /* non-configurable in this runtime */ }
  }

  function enhance(sel) {
    if (!sel || sel.nodeName !== 'SELECT' || !sel.parentNode) return;
    if (sel.dataset && sel.dataset[ENHANCED_FLAG] === '1') {
      sync(sel);
      return;
    }

    bindGlobalListeners();
    if (sel.dataset) sel.dataset[ENHANCED_FLAG] = '1';

    var wrap = document.createElement('div');
    wrap.className = 'sel-wrap' + (sel.classList.contains('cat-select') ? ' sel-compact' : '');

    var trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'sel-trigger';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', MENU_ID);

    var ariaLabel = findLabelText(sel);
    if (ariaLabel) trigger.setAttribute('aria-label', ariaLabel);

    var valEl = document.createElement('span');
    valEl.className = 'sel-val';
    trigger.appendChild(valEl);

    var chevEl = document.createElement('span');
    chevEl.className = 'sel-chev';
    chevEl.innerHTML = CHEV_SVG;
    trigger.appendChild(chevEl);

    sel.parentNode.insertBefore(wrap, sel);
    wrap.appendChild(trigger);
    wrap.appendChild(sel);

    sel.classList.add('sel-native');
    sel.tabIndex = -1;
    sel.setAttribute('aria-hidden', 'true');

    sel._selUi = { wrap: wrap, trigger: trigger, valEl: valEl };

    try {
      sel.focus = function () { trigger.focus(); };
    } catch (eFocus) {}

    wrapProperty(sel, 'value', protoValueDesc);
    wrapProperty(sel, 'selectedIndex', protoIndexDesc);

    sel.addEventListener('change', function () { sync(sel); });

    trigger.addEventListener('click', function (e) {
      e.preventDefault();
      if (sel.disabled) return;
      if (activeSel === sel) closeMenu(true);
      else openMenu(sel, trigger, wrap, 'current');
    });

    trigger.addEventListener('keydown', function (e) {
      if (activeSel === sel) return;
      if (sel.disabled) return;
      var k = e.key;
      if (k === 'Enter' || k === ' ' || k === 'ArrowDown' || k === 'ArrowUp') {
        e.preventDefault();
        openMenu(sel, trigger, wrap, k === 'ArrowUp' ? 'last' : 'current');
      }
    });

    if (typeof MutationObserver !== 'undefined') {
      var obs = new MutationObserver(function () { sync(sel); });
      obs.observe(sel, {
        childList: true,
        subtree: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['disabled', 'title']
      });
    }

    sync(sel);
  }

  function enhanceAll() {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    var selects = document.querySelectorAll('select');
    for (var i = 0; i < selects.length; i++) {
      enhance(selects[i]);
    }
  }

  if (typeof document !== 'undefined' && document.addEventListener) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', enhanceAll);
    } else {
      enhanceAll();
    }
  }

  return {
    enhance: enhance,
    enhanceAll: enhanceAll,
    sync: sync,
    close: function () { closeMenu(false); }
  };
})();
