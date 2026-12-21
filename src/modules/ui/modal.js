/* 共享弹窗工具：统一创建、打开、关闭与焦点定位，保持各业务弹窗自己的 DOM 与事件。 */

export function ensureModal({ id, className = 'modal-mask', html = '', onMount = null }) {
  if (!id) throw new Error('modal id required');
  let mask = document.getElementById(id);
  if (mask) return mask;
  mask = document.createElement('div');
  mask.className = className;
  mask.id = id;
  mask.innerHTML = html;
  document.body.appendChild(mask);
  if (typeof onMount === 'function') onMount(mask);
  return mask;
}

function resolveModal(target) {
  return typeof target === 'string' ? document.getElementById(target) : target;
}

export function openModal(target, options = {}) {
  const mask = resolveModal(target);
  if (!mask) return null;
  mask.classList.add('show');
  if (options.focusSelector) focusFirst(mask, options.focusSelector);
  return mask;
}

export function closeModal(target) {
  const mask = resolveModal(target);
  if (!mask) return null;
  mask.classList.remove('show');
  return mask;
}

export function focusFirst(container, selector = 'button,input,select,textarea,[tabindex]') {
  if (!container || typeof container.querySelector !== 'function') return null;
  const el = container.querySelector(selector);
  if (el && typeof el.focus === 'function') el.focus();
  return el || null;
}