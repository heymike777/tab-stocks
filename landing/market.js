const filters = document.querySelector('.market-filters');
const buttons = filters.querySelectorAll('button');
const assets = document.querySelectorAll('.asset-table tbody tr');
const status = document.querySelector('#filter-status');

function showAssets(selectedButton) {
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button === selectedButton));
  }

  let visibleCount = 0;

  for (const asset of assets) {
    asset.hidden = selectedButton.value !== 'all' && asset.dataset.type !== selectedButton.value;
    if (!asset.hidden) visibleCount += 1;
  }

  status.textContent = `${visibleCount} ${visibleCount === 1 ? 'asset' : 'assets'} shown.`;
}

for (const button of buttons) {
  button.addEventListener('click', () => {
    if (button.getAttribute('aria-pressed') === 'true') return;
    showAssets(button);
    window.dispatchEvent(new CustomEvent('tabstocks:market-filter', { detail: button.value }));
  });
}

filters.hidden = false;
