// Ofisi telefonda və kompüterdə proqram kimi işlətmək: service worker (yalnız təhlükəsiz ünvanda: localhost və ya https).
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => { navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {}); });
}
