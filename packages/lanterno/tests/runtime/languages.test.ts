// From the runtime tests of Sarde (internal/plugin/testdata/search/runtime.test.mjs), assertions
// unchanged.
import { finds, site } from './site';

test('Spanish: accents are optional and word forms match', async () => {
  const search = await site('es', [
    ['Información', 'La educación es importante para los niños.'],
    ['Despliegue', 'Publique su sitio en un servidor.'],
  ]);
  await finds(search, {
    informacion: 'Información',
    información: 'Información',
    informar: 'Información',
    educacion: 'Información',
    nino: 'Información',
  });
});

test('French: accents are optional and word forms match', async () => {
  const search = await site('fr', [
    ['Sécurité générale', "Un événement a été créé à l'université."],
    ['Déploiement', 'Déployez votre site. Les chevaux attendent.'],
    ['Être ou ne pas être', 'Une réflexion sur le théâtre.'],
  ]);
  await finds(search, {
    securite: 'Sécurité générale',
    sécurité: 'Sécurité générale',
    universite: 'Sécurité générale',
    evenement: 'Sécurité générale',
    déployer: 'Déploiement',
    deploiement: 'Déploiement',
    cheval: 'Déploiement',
    'être ou ne pas être': 'Être ou ne pas être',
    'etre ou ne pas etre': 'Être ou ne pas être',
  });
});

test('Portuguese: accents are optional', async () => {
  const search = await site('pt', [
    ['Configuração', 'As informações do site.'],
    ['Outra', 'Nada.'],
  ]);
  await finds(search, {
    configuracao: 'Configuração',
    configuração: 'Configuração',
    informacoes: 'Configuração',
    configurar: 'Configuração',
  });
});

test('Catalan: word forms match and accents are optional', async () => {
  const search = await site('ca', [
    ['Configuració', 'Les configuracions del lloc. Cal abdicar.'],
    ['Llibres', 'Una altra pàgina sobre gorres.', ['Instal·lació']],
  ]);
  await finds(search, {
    'instal·lació': 'Llibres',
    installacio: 'Llibres',
    instalacio: 'Llibres',
    configuració: 'Configuració',
    configuracio: 'Configuració',
    configurar: 'Configuració',
    abdicat: 'Configuració',
    gorra: 'Llibres',
    pagina: 'Llibres',
  });
});

test('Polish: word forms match and accents are optional', async () => {
  const search = await site('pl', [
    ['Aktualizacja', 'Aktualne wersje i książki o kwietniu.'],
    ['Łódź', 'Miasto w Polsce.'],
  ]);
  await finds(search, {
    aktualizacji: 'Aktualizacja',
    aktualizację: 'Aktualizacja',
    aktualnych: 'Aktualizacja',
    książka: 'Aktualizacja',
    ksiazki: 'Aktualizacja',
    kwietnia: 'Aktualizacja',
    lodz: 'Łódź',
  });
});

test('German: sharp s, umlauts and words inside compound titles', async () => {
  const search = await site('de', [
    ['Benutzeroberfläche', 'Hier finden Sie alle Schaltflächen.'],
    ['Größe und Maße', 'Die Bilder liegen in der Straße.'],
    ['Einstellungen', 'Ändern Sie das Thema.', ['Seitenleiste']],
  ]);
  await finds(search, {
    benutzer: 'Benutzeroberfläche',
    oberfläche: 'Benutzeroberfläche',
    oberflache: 'Benutzeroberfläche',
    grosse: 'Größe und Maße',
    strasse: 'Größe und Maße',
    leiste: 'Einstellungen',
    einstellung: 'Einstellungen',
  });
});

test('Slovak: a language without a stemmer still folds accents', async () => {
  const search = await site('sk', [
    ['Príručka', 'Návod na použitie.'],
    ['Slovenská republika', 'Iná stránka.'],
  ]);
  await finds(search, {
    prirucka: 'Príručka',
    príručka: 'Príručka',
    slovenska: 'Slovenská republika',
  });
});

test('Czech: word forms match and accents are optional', async () => {
  const search = await site('cs', [
    ['Instalace', 'Stažení balíčku.'],
    ['Šablony', 'Vzhled každé stránky.'],
    ['Česká republika', 'Jiný text.'],
  ]);
  await finds(search, {
    instalaci: 'Instalace',
    šablonu: 'Šablony',
    sablona: 'Šablony',
    stránku: 'Šablony',
    ceska: 'Česká republika',
  });
});

test('Ukrainian: word forms match', async () => {
  const search = await site('uk', [
    ['Встановлення', 'Завантажте пакет.'],
    ['Шаблони', 'Вигляд кожної сторінки.'],
  ]);
  await finds(search, {
    встановленням: 'Встановлення',
    шаблону: 'Шаблони',
    сторінку: 'Шаблони',
  });
});

test('Bulgarian: a word its stemmer cannot handle does not stop the search', async () => {
  // The Bulgarian stemmer threw on "зелен" and similar words, which failed the whole index.
  const search = await site('bg', [
    ['Зелен чай', 'Напитка от листа.'],
    ['Документи', 'Списък с файлове.'],
  ]);
  await finds(search, { зелен: 'Зелен чай', документи: 'Документи' });
});

test('Chinese, Japanese, Korean and Thai words are found', async () => {
  const zh = await site('zh', [
    ['文档指南', '本页介绍如何搜索和测试文档。Astro 很好用。'],
    ['其他页面', '这里没有相关内容。'],
  ]);
  await finds(zh, { 测试: '文档指南', 搜索: '文档指南', 文档: '文档指南', astro: '文档指南' });

  const ja = await site('ja', [
    ['ドキュメント', 'このページでは検索とテストについて説明します。'],
    ['別のページ', '関連する内容はありません。'],
  ]);
  await finds(ja, { テスト: 'ドキュメント', 検索: 'ドキュメント', ドキュメント: 'ドキュメント' });

  const ko = await site('ko', [
    ['문서', '이 페이지는 검색 기능을 설명합니다.'],
    ['다른 페이지', '관련 내용이 없습니다.'],
  ]);
  await finds(ko, { 검색: '문서' });

  const th = await site('th', [
    ['เอกสาร', 'หน้านี้อธิบายการค้นหาในเว็บไซต์'],
    ['หน้าอื่น', 'ไม่มีเนื้อหาที่เกี่ยวข้อง'],
  ]);
  await finds(th, { ค้นหา: 'เอกสาร' });
});
