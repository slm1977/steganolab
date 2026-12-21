'use strict';

// Guida contestuale comune alle intestazioni del laboratorio.
(() => {
  let active = null;
  let pinned = false;
  let closeTimer;

  function dismiss() {
    clearTimeout(closeTimer);
    if (active) {
      active.hovering = false;
      active.bubble.hidden = true;
      document.body.append(active.bubble);
    }
    active = null;
    pinned = false;
  }

  function placeTooltip() {
    if (!active) return;
    const {trigger, bubble} = active;
    const anchor = trigger.getBoundingClientRect();
    const {clientWidth, clientHeight} = document.documentElement;
    if (!anchor.width || anchor.bottom <= 0 || anchor.top >= clientHeight) {
      dismiss();
      return;
    }
    const {width, height} = bubble.getBoundingClientRect();
    const margin = 8, gap = 6;
    const centered = anchor.left + (anchor.width - width) / 2;
    const left = Math.max(margin, Math.min(centered, clientWidth - width - margin));
    const below = anchor.bottom + gap;
    const top = below + height <= clientHeight - margin
      ? below
      : Math.max(margin, anchor.top - height - gap);
    bubble.style.left = `${left}px`;
    bubble.style.top = `${top}px`;
  }

  function show(tip) {
    clearTimeout(closeTimer);
    if (active !== tip) {
      dismiss();
      active = tip;
      // Anche nelle finestre modali il tooltip resta visibile sopra i pannelli.
      (tip.trigger.closest('dialog') || document.body).append(tip.bubble);
      tip.bubble.hidden = false;
    }
    placeTooltip();
  }

  function scheduleClose(tip) {
    if (active !== tip) return;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      if (active === tip && !pinned && !tip.hovering && document.activeElement !== tip.trigger) dismiss();
    }, 150);
  }

  document.querySelectorAll('[data-info]').forEach((title, index) => {
    // Un controllo focalizzabile rimane utilizzabile anche nel fieldset
    // dell’encoder, quando manca ancora la copertura e i pulsanti sono disabilitati.
    const trigger = document.createElement('span');
    trigger.className = 'info-trigger';
    trigger.tabIndex = 0;
    trigger.setAttribute('role', 'button');
    trigger.setAttribute('aria-label', `Informazioni su ${title.dataset.infoLabel || title.textContent.trim()}`);
    trigger.textContent = 'i';

    const bubble = document.createElement('span');
    bubble.className = 'info-bubble';
    bubble.id = `info-bubble-${index + 1}`;
    bubble.setAttribute('role', 'tooltip');
    bubble.textContent = title.dataset.info;
    bubble.hidden = true;
    trigger.setAttribute('aria-describedby', bubble.id);
    document.body.append(bubble);

    // Conserva il testo delle intestazioni dinamiche e delle label dei cifrari.
    if (title.matches('summary, legend')) {
      title.append(trigger);
    } else {
      const heading = document.createElement('div');
      heading.className = 'heading-with-info';
      title.before(heading);
      heading.append(title, trigger);
    }

    const tip = {trigger, bubble, hovering: false};
    for (const element of [trigger, bubble]) {
      element.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse') {
          tip.hovering = true;
          show(tip);
        }
      });
      element.addEventListener('pointerleave', event => {
        if (event.pointerType === 'mouse') {
          tip.hovering = false;
          scheduleClose(tip);
        }
      });
    }
    trigger.addEventListener('focus', () => show(tip));
    trigger.addEventListener('blur', () => {
      if (active === tip) {
        pinned = false;
        scheduleClose(tip);
      }
    });
    trigger.addEventListener('click', event => {
      event.preventDefault(); // Non aprire/chiudere il details dal suo tooltip.
      event.stopPropagation();
      if (active === tip && pinned) {
        dismiss();
      } else {
        show(tip);
        pinned = true;
      }
    });
    trigger.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        trigger.click();
      }
    });
  });

  document.addEventListener('click', event => {
    if (active && !active.trigger.contains(event.target) && !active.bubble.contains(event.target)) dismiss();
  }, true);
  document.addEventListener('keydown', event => {
    if (active && event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
  }, true);
  document.addEventListener('close', event => {
    if (active && event.target.contains(active.trigger)) dismiss();
  }, true);
  window.addEventListener('resize', placeTooltip);
  window.addEventListener('scroll', placeTooltip, true);
})();
