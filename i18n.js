/* Apps hub — interface text. Same language set and shared keys (plain.lang, plain.theme)
   as the other CRB sites. English is the fallback. Full translations: English, Deutsch,
   Türkçe, Español, Français; every other language shows in the picker and falls back to
   English here. "More languages" opens Google Translate.
   Add a new app by appending to CRB_APPS at the bottom and a one-line description key. */
window.CRB_APPS_I18N = {
  en: { _n: 'English', language: 'Language', more: 'More languages (Google Translate)…',
    moreNote: 'This opens the page through Google Translate, so Google sees this page. Continue?',
    projects: 'Projects', learning: 'Learning', research: 'Research', games: 'Games',
    dark: 'Dark mode', light: 'Light mode',
    intro: 'Apps by CRB — download them and run them on your own computer. More coming soon.',
    open: 'Open', github: 'GitHub', made: 'Made by CRB with Claude.', source: 'Source',
    download: 'Download', dlChoose: 'Choose a download', dlWinSetup: 'Windows (installer)', dlWinPortable: 'Windows (portable, no install)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'A privacy & security toolkit: 37 tools in one hardened desktop app. Everything runs locally.',
    crbpdfD: '124 PDF tools — merge, split, compress, convert, edit, sign, protect and more. Runs on your device: PC, Android, iPhone, iPad.',
    crimsonD: 'An eye made of letters follows your mouse; click the iris for a menu with a PC optimizer (also onto a USB stick), processes, apps, research and homepages.' },

  de: { _n: 'Deutsch', language: 'Sprache', more: 'Weitere Sprachen (Google Übersetzer)…',
    moreNote: 'Das öffnet die Seite über Google Übersetzer, Google sieht also diese Seite. Weiter?',
    projects: 'Projekte', learning: 'Lernen', research: 'Forschung', games: 'Spiele',
    dark: 'Dunkelmodus', light: 'Hellmodus',
    intro: 'Apps von CRB — herunterladen und auf dem eigenen Computer ausführen. Weitere folgen bald.',
    open: 'Öffnen', github: 'GitHub', made: 'Gemacht von CRB mit Claude.', source: 'Quelle',
    download: 'Herunterladen', dlChoose: 'Download wählen', dlWinSetup: 'Windows (Installer)', dlWinPortable: 'Windows (portabel, ohne Installation)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (ZIP)',
    crbhubD: 'Ein Werkzeugkasten für Privatsphäre und Sicherheit: 37 Werkzeuge in einer abgesicherten Desktop-App. Alles läuft lokal.',
    crbpdfD: '124 PDF-Werkzeuge – zusammenfügen, teilen, komprimieren, umwandeln, bearbeiten, unterschreiben, schützen und mehr. Läuft auf deinem Gerät: PC, Android, iPhone, iPad.',
    crimsonD: 'Ein Auge aus Buchstaben folgt deiner Maus; klick auf die Iris für ein Menü mit PC-Optimierer (auch auf USB-Stick), Prozessen, Apps, Research und Homepages.' },

  tr: { _n: 'Türkçe', language: 'Dil', more: 'Daha fazla dil (Google Çeviri)…',
    moreNote: 'Bu, sayfayı Google Çeviri üzerinden açar; Google bu sayfayı görür. Devam edilsin mi?',
    projects: 'Projeler', learning: 'Öğrenme', research: 'Araştırma', games: 'Oyunlar',
    dark: 'Koyu mod', light: 'Açık mod',
    intro: 'CRB uygulamaları — indir ve kendi bilgisayarında çalıştır. Yakında daha fazlası.',
    open: 'Aç', github: 'GitHub', made: 'CRB tarafından Claude ile yapıldı.', source: 'Kaynak',
    download: 'İndir', dlChoose: 'İndirme seç', dlWinSetup: 'Windows (kurulum)', dlWinPortable: 'Windows (taşınabilir, kurulumsuz)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'Bir gizlilik ve güvenlik araç kutusu: güçlendirilmiş tek bir masaüstü uygulamasında 37 araç. Her şey yerel çalışır.',
    crbpdfD: '124 PDF aracı — birleştir, böl, sıkıştır, dönüştür, düzenle, imzala, koru ve daha fazlası. Cihazında çalışır: PC, Android, iPhone, iPad.',
    crimsonD: 'Harflerden oluşan bir göz fareni takip eder; menü için irise tıkla: PC optimize edici (USB belleğe de), işlemler, uygulamalar, araştırmalar ve ana sayfalar.' },

  es: { _n: 'Español', language: 'Idioma', more: 'Más idiomas (Google Translate)…',
    moreNote: 'Esto abre la página a través de Google Translate, así que Google verá esta página. ¿Continuar?',
    projects: 'Proyectos', learning: 'Aprender', research: 'Investigación', games: 'Juegos',
    dark: 'Modo oscuro', light: 'Modo claro',
    intro: 'Apps de CRB — descárgalas y ejecútalas en tu propio ordenador. Pronto habrá más.',
    open: 'Abrir', github: 'GitHub', made: 'Hecho por CRB con Claude.', source: 'Código',
    download: 'Descargar', dlChoose: 'Elige una descarga', dlWinSetup: 'Windows (instalador)', dlWinPortable: 'Windows (portátil, sin instalar)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'Una caja de herramientas de privacidad y seguridad: 37 herramientas en una app de escritorio reforzada. Todo se ejecuta en local.',
    crbpdfD: '124 herramientas PDF: unir, dividir, comprimir, convertir, editar, firmar, proteger y más. Funciona en tu dispositivo: PC, Android, iPhone, iPad.',
    crimsonD: 'Un ojo hecho de letras sigue tu ratón; haz clic en el iris para abrir un menú con optimizador de PC (también en un USB), procesos, apps, investigación y páginas.' },

  fr: { _n: 'Français', language: 'Langue', more: 'Plus de langues (Google Traduction)…',
    moreNote: 'Cela ouvre la page via Google Traduction : Google verra cette page. Continuer ?',
    projects: 'Projets', learning: 'Apprendre', research: 'Recherche', games: 'Jeux',
    dark: 'Mode sombre', light: 'Mode clair',
    intro: 'Applications de CRB — téléchargez-les et lancez-les sur votre propre ordinateur. D’autres à venir.',
    open: 'Ouvrir', github: 'GitHub', made: 'Fait par CRB avec Claude.', source: 'Source',
    download: 'Télécharger', dlChoose: 'Choisir un téléchargement', dlWinSetup: 'Windows (installateur)', dlWinPortable: 'Windows (portable, sans installation)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'Une boîte à outils de confidentialité et de sécurité : 37 outils dans une application de bureau renforcée. Tout fonctionne en local.',
    crbpdfD: '124 outils PDF : fusionner, diviser, compresser, convertir, modifier, signer, protéger et plus. Fonctionne sur votre appareil : PC, Android, iPhone, iPad.',
    crimsonD: 'Un œil fait de lettres suit ta souris ; clique sur l’iris pour un menu avec optimiseur de PC (aussi sur clé USB), processus, apps, recherche et pages d’accueil.' },

  it: { _n: 'Italiano' }, pt: { _n: 'Português' }, nl: { _n: 'Nederlands' }, pl: { _n: 'Polski' },
  ru: { _n: 'Русский' }, uk: { _n: 'Українська' }, ar: { _n: 'العربية', _rtl: true }, fa: { _n: 'فارسی', _rtl: true },
  hi: { _n: 'हिन्दी' }, zh: { _n: '中文' }, ja: { _n: '日本語' }, ko: { _n: '한국어' },
  id: { _n: 'Bahasa Indonesia' }, vi: { _n: 'Tiếng Việt' }, sv: { _n: 'Svenska' }
};

/* The apps shown on the hub. Add a new one here (and a description key above). */
window.CRB_APPS = [
  { id: 'crimson', name: 'Crimson', tag: 'crimsonD', url: '/apps/crimson/', repo: 'https://github.com/brknue/apps/tree/main/crimson', plat: 'Windows',
    downloads: [{ k: 'dlWinZip', url: 'https://github.com/brknue/apps/releases/download/crimson-v1.0.0/Crimson-Windows-1.0.0.zip' }] },
  { id: 'crbhub', name: 'CrbHub', tag: 'crbhubD', url: '/apps/crbhub/', repo: 'https://github.com/brknue/crbhub', plat: 'Windows',
    downloads: [{ k: 'dlWinZip', url: 'https://github.com/brknue/crbhub/releases/latest/download/CrbHub-Windows.zip' }] },
  { id: 'crbpdf', name: 'CrbPDF', tag: 'crbpdfD', url: '/apps/crbpdf/', repo: 'https://github.com/brknue/apps/tree/main/crbpdf', plat: 'Web · Windows · Android · iPhone/iPad',
    downloads: [{ k: 'dlWinSetup', url: 'https://github.com/brknue/apps/releases/download/crbpdf-v1.0.0/CrbPDF-Setup-1.0.0.exe' }, { k: 'dlWinPortable', url: 'https://github.com/brknue/apps/releases/download/crbpdf-v1.0.0/CrbPDF-Portable-1.0.0.exe' }, { k: 'dlAndroid', url: 'https://github.com/brknue/apps/releases/download/crbpdf-v1.0.0/CrbPDF-Android-1.0.0.apk' }] }
];

window.CRB_APPS_MORE_LANGS = [
  ['af','Afrikaans'],['sq','Shqip'],['am','አማርኛ'],['hy','Հայերեն'],['az','Azərbaycanca'],['eu','Euskara'],['be','Беларуская'],['bn','বাংলা'],['bs','Bosanski'],['bg','Български'],
  ['ca','Català'],['ceb','Cebuano'],['ny','Chichewa'],['hr','Hrvatski'],['cs','Čeština'],['da','Dansk'],['eo','Esperanto'],['et','Eesti'],['tl','Filipino'],['fi','Suomi'],
  ['gl','Galego'],['ka','ქართული'],['el','Ελληνικά'],['gu','ગુજરાતી'],['ht','Kreyòl ayisyen'],['ha','Hausa'],['haw','ʻŌlelo Hawaiʻi'],['iw','עברית'],['hmn','Hmoob'],['hu','Magyar'],
  ['is','Íslenska'],['ig','Igbo'],['ga','Gaeilge'],['jw','Basa Jawa'],['kn','ಕನ್ನಡ'],['kk','Қазақша'],['km','ខ្មែរ'],['rw','Kinyarwanda'],['ku','Kurdî'],['ky','Кыргызча'],
  ['lo','ລາວ'],['la','Latina'],['lv','Latviešu'],['lt','Lietuvių'],['lb','Lëtzebuergesch'],['mk','Македонски'],['mg','Malagasy'],['ms','Bahasa Melayu'],['ml','മലയാളം'],['mt','Malti'],
  ['mi','Māori'],['mr','मराठी'],['mn','Монгол'],['my','မြန်မာ'],['ne','नेपाली'],['no','Norsk'],['or','ଓଡ଼ିଆ'],['ps','پښتو'],['pa','ਪੰਜਾਬੀ'],['ro','Română'],
  ['sm','Gagana Samoa'],['gd','Gàidhlig'],['sr','Српски'],['st','Sesotho'],['sn','Shona'],['sd','سنڌي'],['si','සිංහල'],['sk','Slovenčina'],['sl','Slovenščina'],['so','Soomaali'],
  ['su','Basa Sunda'],['sw','Kiswahili'],['tg','Тоҷикӣ'],['ta','தமிழ்'],['tt','Татар'],['te','తెలుగు'],['th','ไทย'],['tk','Türkmençe'],['ur','اردو'],['ug','ئۇيغۇرچە'],
  ['uz','Oʻzbekcha'],['cy','Cymraeg'],['xh','isiXhosa'],['yi','ייִדיש'],['yo','Yorùbá'],['zu','isiZulu'],['zh-TW','中文（繁體）']
];
