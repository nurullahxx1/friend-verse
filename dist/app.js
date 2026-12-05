import { appConfig } from './config.js';
import { rooms } from './rooms.js';
import { mountAuthDialog } from './dialogs.js';

import { playerView } from './quiz-play.js';

const app = document.querySelector('#app');
const header = document.querySelector('#header-template').content.firstElementChild.cloneNode(true);
const landing = document.querySelector('#landing-template').content.firstElementChild.cloneNode(true);
const sessionControls = header.querySelector('.session-controls');
const tagline = header.querySelector('.site-tagline');
const logoutButton = header.querySelector('.logout-button');
let leave;

document.documentElement.lang = appConfig.locale;
document.title = appConfig.name;
header.querySelector('[data-app-name]').textContent = appConfig.name;
app.append(header, landing);

const heroImage = landing.querySelector('.hero-art img');
heroImage.addEventListener('error', () => {
  heroImage.closest('figure').hidden = true;
});

const authDialog = mountAuthDialog((displayName) => {
  tagline.hidden = true;
  sessionControls.hidden = false;
  leave = rooms(displayName, showPage);
});

for (const button of landing.querySelectorAll('[data-method]')) {
  button.addEventListener('click', () => authDialog.openMethod(button.dataset.method));
}

landing.querySelector('[data-guest]').addEventListener('click', authDialog.openGuest);

if (location.pathname.startsWith('/test/')) {
  showPage(playerView(location.pathname.slice('/test/'.length)));
}

logoutButton.addEventListener('click', () => {
  leave?.();
  app.querySelector('#main').replaceWith(landing);
  sessionControls.hidden = true;
  tagline.hidden = false;
  showAtTop(landing.querySelector('h1'));
});

function showAtTop(heading) {
  window.scrollTo(0, 0);
  heading.focus({ preventScroll: true });
}

function showPage(page) {
  app.querySelector('#main').replaceWith(page);
  showAtTop(page.querySelector('h1:not([hidden] h1)'));
}

if (location.hash.startsWith('#room=')) authDialog.openGuest();
