import { appConfig } from './config.js';
import { createDashboard } from './dashboard.js';
import { mountAuthDialog } from './dialogs.js';
import { createQuizEditor } from './quiz-editor.js';
import { playerView, quizOwnerView, registerGuest, storeQuiz } from './quiz-play.js';
import { createCatFeature } from './cat-feature.js';

const app = document.querySelector('#app');
const header = document.querySelector('#header-template').content.firstElementChild.cloneNode(true);
const landing = document.querySelector('#landing-template').content.firstElementChild.cloneNode(true);
const sessionControls = header.querySelector('.session-controls');
const tagline = header.querySelector('.site-tagline');
const logoutButton = header.querySelector('.logout-button');
let guestQueue = Promise.resolve();
let catFeature;

document.documentElement.lang = appConfig.locale;
document.title = appConfig.name;
header.querySelector('[data-app-name]').textContent = appConfig.name;
app.append(header, landing);

const heroImage = landing.querySelector('.hero-art img');
heroImage.addEventListener('error', () => {
  heroImage.closest('figure').hidden = true;
});

const authDialog = mountAuthDialog((displayName) => {
  let editor;
  let catCard;
  let registered = false;
  function connectGuest() {
    const attempt = guestQueue.then(() => registerGuest(displayName));
    guestQueue = attempt.catch(() => {});
    return attempt.then(() => { registered = true; });
  }
  const guestStatus = document.createElement('p');
  guestStatus.className = 'quiz-note';
  guestStatus.setAttribute('role', 'status');
  const registration = connectGuest().catch(() => {
    guestStatus.textContent = 'Misafir kaydı şu anda sunucuya yazılamadı. Sorularını hazırlayabilirsin. Testi kaydederken yeniden deneyeceğiz.';
  });
  const cats = createCatFeature({ onNavigate: showPage, onHome: home, onEditor: openEditor });
  catFeature = cats;
  function home() {
    const updated = cats.dashboardCard();
    if (catCard) catCard.replaceWith(updated);
    else guestStatus.after(updated);
    catCard = updated;
    showPage(dashboard);
  }
  function openEditor() {
    editor ??= createQuizEditor(() => {
      home();
      dashboard.querySelector('.game-card__create').focus({ preventScroll: true });
    }, async (questions, requestId) => {
      const current = editor;
      await registration;
      if (!registered) {
        await connectGuest();
        guestStatus.textContent = '';
      }
      const quiz = await storeQuiz(displayName, questions, requestId);
      if (current.isConnected) showPage(quizOwnerView(home, quiz));
      editor = null;
    });
    const catSlot = editor.querySelector('[data-cat-editor-slot]');
    const companion = cats.editorCard();
    catSlot.replaceChildren(...(companion ? [companion] : []));
    catSlot.hidden = !companion || companion.hidden;
    showPage(editor);
  }
  const dashboard = createDashboard(displayName, openEditor, async () => {
    await registration;
    if (dashboard.isConnected) showPage(quizOwnerView(home));
  });
  dashboard.querySelector('.dashboard-welcome').after(guestStatus);
  tagline.hidden = true;
  sessionControls.hidden = false;
  home();
  if (new URLSearchParams(location.search).get('create') === '1') {
    history.replaceState(null, '', '/');
    openEditor();
  }
});

for (const button of landing.querySelectorAll('[data-method]')) {
  button.addEventListener('click', () => authDialog.openMethod(button.dataset.method));
}

landing.querySelector('[data-guest]').addEventListener('click', authDialog.openGuest);

if (location.pathname.startsWith('/test/')) {
  showPage(playerView(location.pathname.slice('/test/'.length)));
}

logoutButton.addEventListener('click', () => {
  catFeature?.deactivate();
  catFeature = undefined;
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
  catFeature?.deactivate();
  app.querySelector('#main').replaceWith(page);
  showAtTop(page.querySelector('h1:not([hidden] h1)'));
}
