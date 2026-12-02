const ownershipNotice = 'Misafir olarak oluşturduğun testleri ve sonuçlarını bu tarayıcıda yönetebilirsin. Tarayıcı verilerini silersen veya başka bir cihaza geçersen erişimini kaybedebilirsin.';
const letters = 'ABCD';

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function button(label, action, primary = false) {
  const node = element('button', label, primary ? 'quiz-button' : 'quiz-button quiz-button--light');
  node.type = 'button';
  node.addEventListener('click', () => action(node));
  return node;
}

function link(label, href) {
  const node = element('a', label, 'quiz-button quiz-button--light quiz-link');
  node.href = href;
  return node;
}

function notice() {
  const node = element('p', '', 'quiz-error');
  node.setAttribute('role', 'status');
  return node;
}

function view() {
  const main = element('main', '', 'quiz-editor layout-width');
  main.id = 'main';
  main.tabIndex = -1;
  const panel = element('section', '', 'quiz-panel quiz-flow');
  main.append(panel);
  return {
    main,
    show(title, ...nodes) {
      const heading = element('h1', title);
      heading.tabIndex = -1;
      panel.replaceChildren(heading, ...nodes);
      heading.focus();
    },
  };
}

async function request(action, body = {}) {
  let response;
  try {
    response = await fetch('/api/quiz?action=' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(18000),
    });
  } catch {
    throw new Error('Bağlantı kurulamadı. İnternetini kontrol edip tekrar dene.');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error || 'Test servisine şu anda ulaşılamıyor.');
  return data;
}

export function registerGuest(displayName) {
  return request('session', { displayName: displayName || null });
}

export function storeQuiz(ownerName, questions, requestId) {
  return request('create', { ownerName: ownerName || 'Arkadaşın', questions, requestId });
}

function shareControls(quiz) {
  const region = element('div', '', 'quiz-share');
  if (!quiz.active) {
    region.append(element('p', 'Paylaşım bağlantısı kapalı. Önceki sonuçlar korunuyor.'));
    return region;
  }
  const address = new URL('/test/' + quiz.share_token, window.location.origin).href;
  const field = element('input');
  field.type = 'url';
  field.readOnly = true;
  field.value = address;
  field.setAttribute('aria-label', 'Test paylaşım bağlantısı');
  const status = notice();
  const actions = element('div', '', 'quiz-actions');
  actions.append(button('Bağlantıyı kopyala', async () => {
    try {
      await navigator.clipboard.writeText(address);
      status.textContent = 'Bağlantı kopyalandı!';
    } catch {
      field.focus();
      field.select();
      status.textContent = 'Bağlantıyı seçtim. Kopyalama komutunu kullanabilirsin.';
    }
  }, true));
  if (typeof navigator.share === 'function') actions.append(button('Paylaş', async () => {
    try {
      await navigator.share({ title: 'Arkadaşlık testi', url: address });
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Paylaşım açılamadı. Bağlantıyı kopyalayabilirsin.';
    }
  }));
  region.append(field, actions, status, element('p', 'Bu bağlantıya sahip olan herkes testi açabilir. Yalnızca paylaşmak istediğin kişilere gönder.', 'quiz-note'));
  return region;
}

function disableControl(quiz, refresh) {
  const controls = element('div', '', 'quiz-share');
  if (!quiz.active) return controls;
  const status = notice();
  const confirmation = element('div', '', 'quiz-share');
  confirmation.hidden = true;
  const trigger = button('Bağlantıyı devre dışı bırak', () => {
    confirmation.hidden = false;
    trigger.hidden = true;
    cancel.focus();
  });
  const cancel = button('Vazgeç', () => {
    confirmation.hidden = true;
    trigger.hidden = false;
    trigger.focus();
  });
  const confirm = button('Bağlantıyı kapat', async control => {
    control.disabled = cancel.disabled = true;
    status.textContent = '';
    try {
      await request('disable', { id: quiz.id });
      quiz.active = false;
      refresh();
    } catch (error) {
      status.textContent = error.message;
      control.disabled = cancel.disabled = false;
    }
  }, true);
  const actions = element('div', '', 'quiz-actions');
  actions.append(cancel, confirm);
  confirmation.append(element('p', 'Bağlantı artık açılamayacak. Önceki sonuçlar kalacak.'), actions);
  controls.append(trigger, confirmation, status);
  return controls;
}

export function quizOwnerView(onHome, initialQuiz = null) {
  const screen = view();
  const home = () => button('Ana ekrana dön', onHome);

  function showShare(quiz) {
    screen.show('Testin hazır! 🎉',
      element('p', 'Bağlantıyı arkadaşlarınla paylaş ve seni ne kadar tanıdıklarını öğren.'),
      shareControls(quiz), disableControl(quiz, () => showShare(quiz)),
      button('Sonuçları gör', () => showResults(quiz.id)), home(),
      element('p', ownershipNotice, 'quiz-note'));
  }

  async function load(title, action, data, render, retry, back = home) {
    const loading = notice();
    loading.textContent = 'Yükleniyor…';
    screen.show(title, loading, back());
    try {
      render(await request(action, data));
    } catch (error) {
      screen.show(title, element('p', error.message), button('Tekrar dene', retry), back());
    }
  }

  function showMine() {
    return load('Testlerim', 'mine', {}, quizzes => {
      const list = element('div', '', 'quiz-list');
      for (const quiz of quizzes) {
        const card = element('article', '', 'quiz-record');
        card.append(element('h2', `${quiz.owner_name} · ${quiz.total} soru`),
          element('p', `${formatDate(quiz.created_at)} · ${quiz.completed_count ?? 0} tamamlanan çözüm · ${quiz.active ? 'Bağlantı açık' : 'Bağlantı kapalı'}`),
          button('Sonuçları gör', () => showResults(quiz.id)), shareControls(quiz),
          disableControl(quiz, showMine));
        list.append(card);
      }
      if (!quizzes.length) list.append(element('p', 'Bu tarayıcıya bağlı kayıtlı test bulunamadı.'));
      screen.show('Testlerim', element('p', ownershipNotice, 'quiz-note'), list, home());
    }, showMine);
  }

  function showResults(id, page = 0) {
    const back = () => button('Testlerime dön', showMine);
    return load('Test sonuçları', 'results', { id, page }, ({ quiz, results, more, count }) => {
      const list = element('ul', '', 'quiz-result-list');
      for (const result of results) list.append(element('li',
        `${result.player_name} — ${result.correct}/${result.total} doğru — %${result.percentage} — ${formatDate(result.completed_at)}`));
      const controls = element('div', '', 'quiz-actions');
      if (page > 0) controls.append(button('Önceki sayfa', () => showResults(id, page - 1)));
      if (more) controls.append(button('Sonraki sayfa', () => showResults(id, page + 1)));
      screen.show('Test sonuçları', element('p', `${quiz.owner_name} · ${quiz.total} soru · ${count} tamamlanan test`),
        element('p', 'Görünen adlar oyuncuların seçtiği takma adlardır. Aynı adla yapılan tamamlamalar ayrı gösterilir.', 'quiz-note'),
        count ? list : element('p', 'Henüz kimse testini çözmedi. Bağlantıyı arkadaşlarınla paylaşarak başlayabilirsin! 💌'),
        controls, shareControls(quiz), disableControl(quiz, () => showResults(id, page)), back(), home());
    }, () => showResults(id, page), back);
  }

  if (initialQuiz) showShare(initialQuiz);
  else showMine();
  return screen.main;
}

function formatDate(value) {
  return new Intl.DateTimeFormat('tr', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}

export function playerView(shareToken) {
  const screen = view();
  const home = () => link('Ana uygulamaya dön', '/');
  let quiz;
  let playerName;
  let choices;
  let submissionId;
  const title = () => `${quiz.ownerName} · Arkadaşlık testi 💛`;

  async function load() {
    const loading = notice();
    loading.textContent = 'Yükleniyor…';
    screen.show('Arkadaşlık testi', loading, home());
    try {
      quiz = await request('play', { token: shareToken });
      start();
    } catch (error) {
      screen.show('Test açılamadı', element('p', error.message), button('Tekrar dene', load), home());
    }
  }

  function start() {
    const form = element('form', '', 'quiz-share');
    const label = element('label', 'Görünen adın');
    label.htmlFor = 'player-name';
    const field = element('input');
    field.id = label.htmlFor;
    field.type = 'text';
    field.maxLength = 24;
    field.required = true;
    field.setAttribute('aria-describedby', 'player-notice');
    const privacy = element('p', 'Girdiğin görünen ad ve test sonucun, testi hazırlayan kişi tarafından görülebilir.', 'quiz-note');
    privacy.id = 'player-notice';
    const status = notice();
    const begin = element('button', 'Teste başla', 'quiz-button');
    begin.type = 'submit';
    form.append(label, field, privacy, status, begin);
    form.addEventListener('submit', event => {
      event.preventDefault();
      playerName = field.value.trim();
      if (!playerName) {
        status.textContent = 'Başlamak için görünen adını yaz.';
        field.focus();
        return;
      }
      submissionId = crypto.randomUUID();
      choices = Array(quiz.questions.length).fill(null);
      showQuestion(0);
    });
    screen.show(title(), element('p', `${quiz.questions.length} soruyu cevapla ve arkadaşını ne kadar iyi tanıdığını öğren!`), form, home());
  }

  function showQuestion(index) {
    const question = quiz.questions[index];
    const last = index === quiz.questions.length - 1;
    const status = notice();
    const progress = element('progress');
    progress.max = quiz.questions.length;
    progress.value = index + 1;
    progress.setAttribute('aria-label', 'Test ilerlemesi');
    const fieldset = element('fieldset', '', 'quiz-answers quiz-choice-list');
    fieldset.append(element('legend', question.text));
    question.options.forEach((option, slot) => {
      const label = element('label', '', 'quiz-choice');
      const input = element('input');
      input.type = 'radio';
      input.name = 'answer';
      input.checked = choices[index] === slot;
      input.addEventListener('change', () => {
        choices[index] = slot;
        status.textContent = '';
      });
      label.append(input, element('span', `${letters[slot]}) ${option}`));
      fieldset.append(label);
    });
    const actions = element('div', '', 'quiz-actions');
    const previous = button('Önceki soru', () => showQuestion(index - 1));
    if (index > 0) actions.append(previous);
    const next = button(last ? 'Testi bitir' : 'Sonraki soru', async control => {
      if (choices[index] === null) {
        status.textContent = 'Devam etmek için bir cevap seç. 😊';
        fieldset.querySelector('input').focus();
        return;
      }
      if (!last) {
        showQuestion(index + 1);
        return;
      }
      fieldset.disabled = previous.disabled = control.disabled = true;
      control.textContent = 'Sonuç kaydediliyor…';
      status.textContent = '';
      try {
        resultScreen(await request('submit', { token: shareToken, submissionId, playerName, choices }));
      } catch (error) {
        status.textContent = error.message;
        control.textContent = 'Tekrar dene';
        fieldset.disabled = previous.disabled = control.disabled = false;
      }
    }, true);
    actions.append(next);
    screen.show(`Soru ${index + 1} / ${quiz.questions.length}`, progress, fieldset, status, actions);
  }

  function resultScreen(result) {
    const message = result.percentage >= 75 ? 'Birbirinizi çok iyi tanıyorsunuz!' :
      result.percentage >= 40 ? 'Birlikte daha çok şey keşfedebilirsiniz!' : 'Birbirinizi tanımaya devam edin!';
    screen.show(`Harika iş, ${result.player_name}! 🎉`, element('p', `${result.owner_name} · Arkadaşlık testi`),
      element('p', `${result.correct} / ${result.total} doğru · %${result.percentage}`, 'quiz-score'),
      element('p', message), link('Ben de test oluşturacağım', '/?create=1'), home());
  }

  load();
  return screen.main;
}
