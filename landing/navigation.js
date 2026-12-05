const header = document.querySelector('.site-header');
const nav = document.querySelector('#site-nav');
const menu = document.querySelector('.mobile-nav-button');
const groups = [...nav.querySelectorAll('details')];

function setMenuOpen(open) {
  menu.setAttribute('aria-expanded', String(open));
  if (!open) {
    for (const group of groups) group.open = false;
  }
}

menu.hidden = false;
header.classList.add('nav-ready');
menu.addEventListener('click', () => setMenuOpen(menu.getAttribute('aria-expanded') === 'false'));

document.addEventListener('click', event => {
  if (!header.contains(event.target) || event.target.closest('a')) setMenuOpen(false);
});

header.addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  const openGroup = groups.find(group => group.open);
  if (openGroup) {
    openGroup.open = false;
    openGroup.querySelector('summary').focus();
  } else if (menu.getAttribute('aria-expanded') === 'true') {
    setMenuOpen(false);
    menu.focus();
  }
});
