const upcomingGames = [
  {
    theme: 'quiz',
    icon: '?',
    title: 'Beni ne kadar tanıyorsun?',
    description: 'Kendin hakkında sorular hazırla, bağlantıyı paylaş ve arkadaşlarının sonuçlarını gör.',
  },
  {
    theme: 'group',
    icon: '♡',
    title: 'Kim daha çok?',
    description: 'Eğlenceli soruları cevaplayın ve arkadaş grubunuzdaki enleri keşfedin.',
  },
  {
    theme: 'daily',
    icon: '✦',
    title: 'Günün sorusu',
    description: 'Her gün yeni bir soruyla birbiriniz hakkında yeni şeyler öğrenin.',
  },
];

function createGameCard(game, onCreateQuiz) {
  const card = document.createElement('article');
  card.className = `game-card game-card--${game.theme}`;
  card.innerHTML = `
    <div class="game-card__top">
      <span class="game-card__icon" aria-hidden="true"></span>
      <span class="game-card__status">Yakında</span>
    </div>
    <h3></h3>
    <p></p>
  `;
  card.querySelector('.game-card__icon').textContent = game.icon;
  card.querySelector('h3').textContent = game.title;
  card.querySelector('p').textContent = game.description;
  if (game.theme === 'quiz') {
    card.querySelector('.game-card__status').textContent = 'Arkadaşlık testi';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'quiz-button game-card__create';
    button.textContent = 'Test oluştur';
    button.addEventListener('click', onCreateQuiz);
    card.append(button);
  }
  return card;
}

export function createDashboard(displayName, onCreateQuiz, onMyQuizzes) {
  const dashboard = document.createElement('main');
  dashboard.id = 'main';
  dashboard.className = 'dashboard layout-width';
  dashboard.tabIndex = -1;
  dashboard.innerHTML = `
    <section class="dashboard-welcome" aria-labelledby="dashboard-title">
      <div class="dashboard-welcome__copy">
        <h1 id="dashboard-title" tabindex="-1"></h1>
        <p>Arkadaşlarınla eğlenceli anlar yaşamaya hazır mısın?</p>
      </div>
      <div class="dashboard-welcome__art" aria-hidden="true">
        <span class="dashboard-spark dashboard-spark--left">✦</span>
        <span class="dashboard-spark dashboard-spark--right">✧</span>
        <span class="dashboard-friend dashboard-friend--mango"><i></i></span>
        <span class="dashboard-friend dashboard-friend--lilac"><i></i></span>
      </div>
    </section>
    <section class="dashboard-games" aria-labelledby="dashboard-games-title">
      <h2 id="dashboard-games-title">Birlikte neler yapacağız?</h2>
      <div class="game-grid"></div>
    </section>
  `;

  const name = displayName?.trim() || 'arkadaşım';
  dashboard.querySelector('h1').textContent = `Merhaba, ${name}! 👋`;
  dashboard.querySelector('.game-grid').append(...upcomingGames.map(game => createGameCard(game, onCreateQuiz)));
  const mine = document.createElement('button');
  mine.className = 'quiz-button quiz-button--light game-card__create';
  mine.type = 'button';
  mine.textContent = 'Testlerim';
  mine.addEventListener('click', onMyQuizzes);
  dashboard.querySelector('.game-card--quiz').append(' ', mine);
  return dashboard;
}
