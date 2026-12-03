import { cats } from './cat-catalog.js';

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function action(label, onClick, primary = false) {
  const button = element('button', primary ? 'cat-button' : 'cat-button cat-button--secondary', label);
  button.type = 'button';
  button.addEventListener('click', onClick);
  return button;
}

function preview(cat) {
  const frame = element('span', 'cat-preview');
  const placeholder = element('span', 'cat-preview__paw', '🐾');
  placeholder.setAttribute('aria-hidden', 'true');
  frame.append(placeholder);
  if (cat?.preview) {
    const image = element('img');
    image.alt = '';
    image.loading = 'lazy';
    image.decoding = 'async';
    image.addEventListener('load', () => { placeholder.hidden = true; });
    image.addEventListener('error', () => image.remove());
    image.src = cat.preview;
    frame.append(image);
  }
  return frame;
}

function page(title, description, backLabel, back) {
  const main = element('main', 'cat-page layout-width');
  main.id = 'main';
  main.tabIndex = -1;
  const intro = element('header', 'cat-page__intro');
  const heading = element('h1', '', title);
  heading.tabIndex = -1;
  intro.append(heading, element('p', '', description));
  main.append(action(backLabel, back), intro);
  return main;
}

export function createCatFeature({ onNavigate, onHome, onEditor }) {
  let selected = null;
  let viewer;

  function deactivate() {
    viewer?.dispose?.();
    viewer = undefined;
  }

  async function displayModel(host, cat) {
    const currentViewer = {};
    viewer = currentViewer;
    const pending = element('p', 'cat-viewport__status', 'Kedi görünümü hazırlanıyor…');
    pending.setAttribute('role', 'status');
    host.append(pending);

    try {
      const { mountCatViewer } = await import('./cat-viewer.js');
      if (viewer !== currentViewer || !host.isConnected) return;
      host.replaceChildren();
      currentViewer.dispose = mountCatViewer(host, cat);
    } catch {
      if (viewer !== currentViewer || !host.isConnected) return;
      pending.textContent = '3D görünüm yüklenemedi.';
      host.replaceChildren(preview(cat), pending);
    }
  }

  function openChoice(returnTo, back, backLabel) {
    const choice = page('Kendine bir kedi dost seç! 🐾',
      'Sekiz farklı kedi arasından en sevdiğini seç. İstersen daha sonra değiştirebilirsin.', backLabel, back);
    const form = element('form', 'cat-choice');
    const grid = element('fieldset', 'cat-choice__grid');
    grid.append(element('legend', 'cat-visually-hidden', 'Kedi seçenekleri'));
    const select = element('button', 'cat-button', 'Bu kediyi seç');
    select.type = 'submit';
    select.disabled = !selected;

    for (const cat of cats) {
      const option = element('label', 'cat-option');
      const radio = element('input', 'cat-visually-hidden');
      radio.type = 'radio';
      radio.name = 'cat';
      radio.value = cat.id;
      radio.checked = selected?.id === cat.id;
      const mark = element('span', 'cat-option__mark', '✓');
      mark.setAttribute('aria-hidden', 'true');
      const eyes = element('span', 'cat-option__eye', `${cat.eye} gözlü`);
      eyes.dataset.eye = cat.eye;
      option.append(radio, preview(cat), element('strong', '', cat.name), eyes, mark);
      grid.append(option);
    }

    form.addEventListener('change', () => { select.disabled = false; });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const id = new FormData(form).get('cat');
      const cat = cats.find(item => item.id === id);
      if (!cat) return;
      selected = cat;
      openProfile(returnTo);
    });

    const footer = element('div', 'cat-choice__footer');
    footer.append(element('p', 'cat-session-note', 'Seçimin yalnızca bu oturumda geçerli.'), select);
    form.append(grid, footer);
    choice.append(form);
    onNavigate(choice);
  }

  function openProfile(returnTo = onHome) {
    const backLabel = returnTo === onEditor ? 'Soruya dön' : 'Ana ekrana dön';
    if (!selected) {
      openChoice(returnTo, returnTo, backLabel);
      return;
    }

    const profile = page('Kedi profilin', `${selected.name} · ${selected.eye} gözlü. ${selected.description ?? ''}`.trim(), backLabel, returnTo);
    const host = element('section', 'cat-scene');
    host.setAttribute('aria-label', `${selected.name} görünümü`);
    const footer = element('div', 'cat-profile__footer');
    footer.append(element('p', 'cat-session-note', 'Seçimin yalnızca bu oturumda geçerli.'), action('Kediyi değiştir',
      () => openChoice(returnTo, () => openProfile(returnTo), 'Kedi profiline dön'), true));
    const credits = element('a', 'cat-session-note', '3D model kaynakları ve lisanslar');
    credits.href = '/cats/ATTRIBUTION.txt';
    credits.target = '_blank';
    credits.rel = 'noopener noreferrer';
    profile.append(host, footer, credits);
    onNavigate(profile);
    void displayModel(host, selected);
  }

  function dashboardCard() {
    const card = element('section', 'cat-widget cat-widget--dashboard');
    const copy = element('div', 'cat-widget__copy');
    copy.append(element('h2', '', selected?.name ?? 'Kedi dostun'),
      element('p', '', selected ? `${selected.eye} gözlü` : 'Misafir oturumun için bir kedi seç.'));
    card.append(preview(selected), copy, action(selected ? 'Kedi profilini aç' : 'Kedini seç', () => openProfile(), true));
    return card;
  }

  function editorCard() {
    const card = element('aside', 'cat-widget cat-widget--editor');
    card.hidden = !selected;
    if (!selected) return card;

    card.setAttribute('aria-label', 'Kedi dostun');
    const copy = element('div', 'cat-widget__copy');
    copy.append(element('strong', '', selected.name), element('p', '', `${selected.eye} gözlü`));
    card.append(preview(selected), copy, action('Kedi profili', () => openProfile(onEditor)));
    return card;
  }

  return { dashboardCard, editorCard, openProfile, deactivate };
}
