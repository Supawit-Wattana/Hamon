'use strict';

function createReviewViewport(drawEdges) {
  const byId = id => document.getElementById(id);
  const viewport = byId('viewport');
  const surface = byId('surface');
  const graph = byId('graph');
  let scale = 1;

  function reveal(card) {
    const rect = card.getBoundingClientRect();
    const bounds = viewport.getBoundingClientRect();
    if (rect.left < bounds.left || rect.right > bounds.right) {
      viewport.scrollLeft += rect.left + rect.width / 2 - bounds.left - bounds.width / 2;
    }
    if (rect.top < bounds.top || rect.bottom > bounds.bottom) {
      viewport.scrollTop += rect.top + rect.height / 2 - bounds.top - bounds.height / 2;
    }
  }

  function fitScale() {
    return Math.min(1, viewport.clientWidth / graph.offsetWidth, viewport.clientHeight / graph.offsetHeight);
  }

  function setScale(value, center = true) {
    const x = (viewport.scrollLeft + viewport.clientWidth / 2) / scale;
    const y = (viewport.scrollTop + viewport.clientHeight / 2) / scale;
    graph.style.minHeight = viewport.clientHeight + 'px';
    const minimum = Math.min(0.5, fitScale());
    scale = Math.max(minimum, Math.min(1.6, value));
    graph.style.transform = 'scale(' + scale + ')';
    const width = Math.ceil(graph.offsetWidth * scale);
    const height = Math.ceil(graph.offsetHeight * scale);
    surface.style.width = Math.max(width, viewport.clientWidth) + 'px';
    surface.style.height = Math.max(height, viewport.clientHeight) + 'px';
    graph.style.left = Math.max(0, (viewport.clientWidth - width) / 2) + 'px';
    graph.style.top = Math.max(0, (viewport.clientHeight - height) / 2) + 'px';
    viewport.scrollLeft = center ? x * scale - viewport.clientWidth / 2 : 0;
    viewport.scrollTop = center ? y * scale - viewport.clientHeight / 2 : 0;
    byId('zoom-value').value = Math.round(scale * 100) + '%';
    byId('zoom-out').disabled = scale <= minimum;
    byId('zoom-in').disabled = scale >= 1.6;
    drawEdges(scale);
  }

  byId('zoom-out').addEventListener('click', () => setScale(scale / 1.2));
  byId('zoom-in').addEventListener('click', () => setScale(scale * 1.2));
  byId('fit').addEventListener('click', () => setScale(fitScale(), false));

  let drag;
  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.pointerType !== 'mouse' || event.target.closest('button')) return;
    if (event.offsetX >= viewport.clientWidth && event.target === viewport) return;
    if (event.offsetY >= viewport.clientHeight && event.target === viewport) return;
    viewport.setPointerCapture(event.pointerId);
    drag = {x: event.clientX, y: event.clientY, left: viewport.scrollLeft, top: viewport.scrollTop};
    viewport.classList.add('dragging');
  });
  viewport.addEventListener('pointermove', event => {
    if (!drag) return;
    viewport.scrollLeft = drag.left + drag.x - event.clientX;
    viewport.scrollTop = drag.top + drag.y - event.clientY;
  });
  viewport.addEventListener('lostpointercapture', () => {
    drag = undefined;
    viewport.classList.remove('dragging');
  });

  new ResizeObserver(() => setScale(scale)).observe(viewport);
  return {reset: () => setScale(1, false), reveal};
}
