import { useEffect } from 'react';

// Sets `data-input` on the root to `pointer` or `keyboard` (Tab), so the focus ring shows only after Tab:
// a browser matches :focus-visible on a clicked element once any key is pressed.
export function PointerFocus() {
  useEffect(() => {
    const root = document.documentElement;
    const onPointerDown = () => {
      root.dataset.input = 'pointer';
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Tab' || event.altKey || event.ctrlKey || event.metaKey) return;
      root.dataset.input = 'keyboard';
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
      delete root.dataset.input;
    };
  }, []);
  return null;
}
