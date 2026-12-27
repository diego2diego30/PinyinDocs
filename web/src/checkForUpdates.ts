/**
 * A page that stays open does not look for a new version of the app.
 * So look each time the reader returns to it. The app then reloads itself if there is one.
 */
export function checkForUpdates(registration: Pick<ServiceWorkerRegistration, 'update'>, page: Document = document) {
  page.addEventListener('visibilitychange', () => {
    // Without a network the check fails, and the saved version stays.
    if (page.visibilityState === 'visible') void Promise.resolve(registration.update()).catch(() => undefined);
  });
}
