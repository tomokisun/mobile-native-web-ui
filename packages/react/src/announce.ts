let region: HTMLElement | undefined;

/**
 * Has screen readers say something that changed without taking the focus, such as "3 results". What is
 * said may be cut off by what the user does next, so it also has to be on the screen.
 */
export function announce(message: string): void {
  if (!region?.isConnected) {
    region = document.createElement('div');
    region.setAttribute('role', 'status');
    region.style.cssText = 'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
    document.body.append(region);
  }
  const target = region;
  target.textContent = '';
  // Screen readers only report a change, so the region is there, and empty, for a moment.
  setTimeout(() => { target.textContent = message; }, 100);
}
