/** Accept only the selected HA camera's still-image endpoint, never arbitrary URLs. */
export function itCameraUrl(path: unknown, entityId: string, base: string): string | undefined {
  if (typeof path !== 'string' || !/^camera\.[a-z0-9_]+$/.test(entityId)) return;
  try {
    const origin=new URL(base),url=new URL(path,origin);
    if (!['http:','https:'].includes(url.protocol)||url.origin!==origin.origin||url.pathname!==`/api/camera_proxy/${entityId}`) return;
    return url.href;
  } catch { return; }
}

/**
 * A still picture through this server's own proxy, so WebGL may use it. Resolved against
 * the page: the add-on build has a relative base and can be served below a sub path.
 */
export function stillProxyUrl(route: 'ha-camera' | 'ha-media', entityId: string, search: string,
  app: string | URL = new URL(import.meta.env.BASE_URL, window.location.href)): string {
  return new URL(`${route}/${entityId}${search}`, app).href;
}
