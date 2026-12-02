/* Soft refresh: the same action for a button and a deliberate top-of-page pull. */
(function (global) {
  'use strict';
  const ignored = 'a,button,input,select,textarea,label,video,audio,iframe,[contenteditable],[role="slider"],[role="dialog"],dialog,[data-no-refresh],.modal,.playerWrap,.scout-player';
  function preserve(update) {
    const doc = global.document, active = doc.activeElement;
    const top = global.scrollY || doc.scrollingElement?.scrollTop || 0;
    const left = global.scrollX || 0;
    const id = active?.id, start = active?.selectionStart, end = active?.selectionEnd;
    const rails = [...doc.querySelectorAll('[data-refresh-scroll],.tiles,.calFollowingRail,.lumaUpNextRail,.lumaHomePremiereRail')]
      .map((node, index) => ({ node, index, left: node.scrollLeft }));
    try { return update(); }
    finally {
      const next = id && doc.getElementById(id);
      if (next && next !== active && doc.activeElement !== next && (!doc.activeElement || doc.activeElement === doc.body)) {
        next.focus?.({ preventScroll: true });
        if (typeof start === 'number') try { next.setSelectionRange(start, end); } catch (_) {}
      }
      for (const saved of rails) if (saved.node.isConnected) saved.node.scrollLeft = saved.left;
      global.scrollTo?.({ left, top, behavior: 'instant' });
    }
  }
  function mount(options) {
    const doc = global.document, button = doc.getElementById(options.button), status = doc.getElementById(options.status);
    if (!button || !status) return null;
    const label = button.querySelector('[data-refresh-label]') || button;
    const originalLabel = label.textContent;
    const indicator = doc.createElement('div');
    indicator.className = 'app-pull-indicator'; indicator.hidden = true; indicator.setAttribute('aria-hidden', 'true');
    doc.body.appendChild(indicator);
    let flight = null, gesture = null, lastUpdated = '', finishTimer = null, previousScope;
    const available = () => options.enabled ? options.enabled() : true;
    const externalBusy = () => options.isBusy ? options.isBusy() : false;
    const scope = () => options.scope ? options.scope() : '';
    function sync() {
      const currentScope=scope();
      if(previousScope!==undefined&&previousScope!==currentScope){status.textContent="";lastUpdated="";}
      previousScope=currentScope;
      const enabled = available();
      button.hidden = !enabled;
      button.disabled = !!flight || externalBusy() || !enabled;
      button.setAttribute('aria-busy', String(!!flight));
      doc.documentElement.classList.toggle('app-soft-refresh', enabled);
    }
    function resetGesture() { gesture = null; if (!flight) { indicator.hidden = true; indicator.style.transform = ''; } }
    function run() {
      if (flight) return flight;
      if (!available() || externalBusy()) return Promise.resolve(false);
      const requestScope = scope();
      clearTimeout(finishTimer); status.textContent = 'Refreshing…'; status.dataset.state = 'busy'; label.textContent = 'Refreshing…';
      indicator.hidden = false; indicator.textContent = 'Refreshing…'; indicator.style.transform = 'translate(-50%, 0)';
      flight = Promise.resolve().then(() => options.refresh()).then(result => {
        if (scope() !== requestScope) return false;
        if (result === false || result?.ok === false) throw new Error(result?.message || 'Refresh did not finish. Try again.');
        lastUpdated = new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
        status.textContent = result?.message || 'Updated ' + lastUpdated;
        status.dataset.state = 'success'; indicator.textContent = 'Updated'; return true;
      }).catch(error => {
        if (scope() === requestScope) {
          status.textContent = String(error?.message || 'Could not refresh. Try again.').replace(/https?:\/\/\S+/g, '[source]').slice(0,180);
          status.dataset.state = 'error'; indicator.textContent = 'Could not refresh';
        }
        return false;
      }).finally(() => {
        flight = null; label.textContent = originalLabel; sync();
        finishTimer = setTimeout(() => { indicator.hidden = true; }, 1000);
      });
      sync(); return flight;
    }
    function atTop() { return (global.scrollY || doc.scrollingElement?.scrollTop || 0) <= 1; }
    function eligibleTarget(target) {
      if (!target || target.closest?.(ignored)) return false;
      for (let node = target; node && node !== doc.body && node !== doc.documentElement; node = node.parentElement) {
        const style = global.getComputedStyle(node);
        if (/(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 1) return false;
        if (/(auto|scroll)/.test(style.overflowX) && node.scrollWidth > node.clientWidth + 1) return false;
      }
      return true;
    }
    function start(event) {
      resetGesture();
      if ((global.visualViewport?.scale || 1) > 1 || event.touches?.length !== 1 || flight || externalBusy() || !available() || !atTop() || !eligibleTarget(event.target)) return;
      const touch = event.touches[0]; gesture = { x: touch.clientX, y: touch.clientY, distance: 0, scope: scope() };
    }
    function move(event) {
      if (!gesture) return;
      if (event.touches?.length !== 1 || !available() || scope() !== gesture.scope || !atTop()) { resetGesture(); return; }
      const dx = event.touches[0].clientX - gesture.x, dy = event.touches[0].clientY - gesture.y;
      if (dy < -4 || Math.abs(dx) > Math.max(14, Math.abs(dy) * .7)) { resetGesture(); return; }
      gesture.distance = Math.max(0, dy);
      if (dy < 12) return;
      if (event.cancelable) event.preventDefault();
      indicator.hidden = false; indicator.textContent = dy >= 86 ? 'Release to refresh' : 'Pull to refresh';
      indicator.style.transform = 'translate(-50%, ' + Math.min(dy * .35, 30) + 'px)';
    }
    function end() { const ready = gesture && gesture.distance >= 86 && gesture.scope === scope(); resetGesture(); if (ready) void run(); }
    button.addEventListener('click', run);
    doc.addEventListener('touchstart', start, { passive: true });
    doc.addEventListener('touchmove', move, { passive: false });
    doc.addEventListener('touchend', end, { passive: true });
    doc.addEventListener('touchcancel', resetGesture, { passive: true });
    global.addEventListener?.('pagehide', resetGesture);
    if(typeof global.MutationObserver==='function')new global.MutationObserver(sync).observe(doc.body,{childList:true,subtree:true});
    sync();
    return { run, sync, get busy() { return !!flight; }, get lastUpdated() { return lastUpdated; } };
  }
  global.RefreshControls = { mount, preserve };
})(typeof window === 'undefined' ? globalThis : window);
