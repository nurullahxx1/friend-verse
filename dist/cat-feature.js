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

function preview(cat, animated = false) {
  const frame = element('span', animated ? 'cat-preview cat-preview--alive' : 'cat-preview');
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
    if (animated && cat.blinkPreview) {
      const blink = element('img', 'cat-preview__blink');
      blink.alt = '';
      blink.loading = 'lazy';
      blink.decoding = 'async';
      blink.addEventListener('error', () => blink.remove());
      blink.src = cat.blinkPreview;
      frame.append(blink);
    }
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

export function createCatFeature({ onNavigate, onHome }) {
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

  function openChoice(returnTo, backLabel) {
    const choice = page('Kendine bir kedi dost seç! 🐾',
      'Sekiz farklı kedi arasından en sevdiğini seç. İstersen daha sonra değiştirebilirsin.',
      'Kedi profiline dön', () => openProfile(returnTo, backLabel));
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
      openProfile(returnTo, backLabel);
    });

    const footer = element('div', 'cat-choice__footer');
    footer.append(element('p', 'cat-session-note', 'Seçimin yalnızca bu oturumda geçerli.'), select);
    form.append(grid, footer);
    choice.append(form);
    onNavigate(choice);
  }

  function openProfile(returnTo, backLabel) {
    if (!selected) {
      const profile = page('Kedi profilin', 'Profilinde görmek istediğin kedi dostunu seç.', backLabel, returnTo);
      profile.append(action('Kedini seç', () => openChoice(returnTo, backLabel), true));
      onNavigate(profile);
      return;
    }

    const profile = page('Kedi profilin', `${selected.name} · ${selected.eye} gözlü. ${selected.description ?? ''}`.trim(), backLabel, returnTo);
    const host = element('section', 'cat-scene');
    host.setAttribute('aria-label', `${selected.name} görünümü`);
    const footer = element('div', 'cat-profile__footer');
    footer.append(element('p', 'cat-session-note', 'Seçimin yalnızca bu oturumda geçerli.'), action('Kediyi değiştir',
      () => openChoice(returnTo, backLabel), true));
    const credits = element('a', 'cat-session-note', '3D model kaynakları ve lisanslar');
    credits.href = '/cats/ATTRIBUTION.txt';
    credits.target = '_blank';
    credits.rel = 'noopener noreferrer';
    profile.append(host, footer, credits);
    onNavigate(profile);
    void displayModel(host, selected);
  }

  function dockButton(returnTo = onHome, backLabel = 'Ana ekrana dön') {
    const button = action('', () => openProfile(returnTo, backLabel));
    button.className = 'cat-dock__button';
    button.title = selected?.name ?? 'Kedi profilin';
    button.setAttribute('aria-label', selected ? `Kedi profilini aç: ${selected.name}` : 'Kedi profilini aç');
    button.append(preview(selected, true));
    return button;
  }

  return { dockButton, deactivate };
}
