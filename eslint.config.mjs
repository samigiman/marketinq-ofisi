// ESLint (flat config). Asılılıq yoxdur: yalnız real xətaları tutan qaydalar (təyin olunmamış dəyişən, istifadə olunmayan,
// təkrarlanan açar, əlçatmaz kod, const-un dəyişdirilməsi). Üslub qaydaları yoxdur.
//   npx eslint@9 .
const node = ['process', 'console', 'Buffer', 'URL', 'URLSearchParams', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'queueMicrotask',
  'fetch', 'AbortController', 'TextDecoder', 'TextEncoder', 'structuredClone', 'performance', 'globalThis', 'Response', 'Request', 'Headers', 'FormData', 'Blob', '__dirname', '__filename', 'require', 'module', 'crypto', 'AbortSignal'];
const browser = ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'requestAnimationFrame', 'cancelAnimationFrame', 'ResizeObserver', 'MutationObserver',
  'IntersectionObserver', 'EventSource', 'HTMLElement', 'Element', 'Node', 'Event', 'CustomEvent', 'KeyboardEvent', 'PointerEvent', 'MouseEvent', 'getComputedStyle', 'matchMedia',
  'Image', 'Audio', 'Option', 'OffscreenCanvas', 'ImageData', 'DOMParser', 'XMLSerializer', 'btoa', 'atob', 'alert', 'prompt', 'innerWidth', 'innerHeight', 'devicePixelRatio', 'screen',
  'CSS', 'history', 'FileReader', 'File', 'crypto', 'ImageBitmap', 'createImageBitmap', 'self', 'WebGLRenderingContext', 'DataTransfer', 'HTMLCanvasElement', 'SVGElement',
  'TouchEvent', 'WheelEvent', 'FocusEvent', 'DOMRect', 'DOMPoint', 'Path2D', 'Worker', 'SharedArrayBuffer', 'WebAssembly', 'XMLHttpRequest', 'caches', 'indexedDB', 'speechSynthesis', 'addEventListener', 'removeEventListener', 'dispatchEvent'];
const toObj = names => Object.fromEntries(names.map(n => [n, 'readonly']));

const rules = {
  'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_', ignoreRestSiblings: true }],
  'no-dupe-keys': 'error', 'no-dupe-args': 'error', 'no-dupe-else-if': 'error', 'no-duplicate-case': 'error', 'no-unreachable': 'error',
  'no-const-assign': 'error', 'no-func-assign': 'error', 'no-import-assign': 'error', 'no-self-assign': 'error', 'no-unsafe-finally': 'error',
  'no-redeclare': 'error', 'no-shadow-restricted-names': 'error', 'use-isnan': 'error', 'valid-typeof': 'error', 'no-unsafe-negation': 'error',
  'no-cond-assign': ['error', 'except-parens'], 'getter-return': 'error', 'no-setter-return': 'error', 'no-sparse-arrays': 'error', 'no-loss-of-precision': 'error',
};

export default [
  { ignores: ['public/vendor/**', 'node_modules/**', 'outputs/**', 'yaddas/**', 'data/**', 'assets-src/**', 'coverage/**'] },
  { files: ['**/*.mjs'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: toObj(node) }, rules },
  { files: ['public/**/*.js'], languageOptions: { ecmaVersion: 2024, sourceType: 'module', globals: toObj([...browser, 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'console', 'fetch', 'URL', 'URLSearchParams', 'AbortController', 'TextDecoder', 'TextEncoder', 'performance', 'globalThis', 'Response', 'Blob', 'FormData']) }, rules },
];
