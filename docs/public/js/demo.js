// The demo buttons of the pages. A button with data-demo="modal" opens a search modal of its own on
// the index of this site. The components are the ones the site's own search uses.
(function () {
  const buttons = document.querySelectorAll('[data-demo="modal"]');
  if (!buttons.length) return;
  const base = ((window.__SARDE__ && window.__SARDE__.basePath) || '/').replace(/\/$/, '');
  const vendor = `${base}/assets/vendor/lantern/`;

  buttons.forEach((button, index) => {
    let modal;
    button.addEventListener('click', async () => {
      if (!modal) {
        await import(`${vendor}lantern-ui.js`);
        modal = document.createElement('lantern-modal');
        const settings = {
          // Each demo has its own search and its own recent searches.
          instance: `demo-${index}`,
          'storage-key': 'lantern-docs-demo',
          src: `${base}/search-index.en.json`,
          lang: 'en',
          stemmer: `${vendor}stemmers/en.js`,
          options: button.dataset.options,
          class: `sarde-search-modal ${button.dataset.class || ''}`,
        };
        for (const [name, value] of Object.entries(settings)) {
          if (value) modal.setAttribute(name, value);
        }
        document.body.append(modal);
      }
      modal.open();
    });
    button.disabled = false;
  });
})();
