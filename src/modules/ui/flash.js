/* 共享闪烁提示：给目标块短暂添加 p0-flash 类。 */

export function flash(el) {
  if (!el) return;
  el.classList.remove('p0-flash');
  void el.offsetWidth;
  el.classList.add('p0-flash');
  setTimeout(() => el.classList.remove('p0-flash'), 1200);
}