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
    intro: 'Apps by CRB — use them in your browser or download them for your computer. More coming soon.',
    open: 'Open', github: 'GitHub', made: 'Made by CRB with Claude.', source: 'Source',
    download: 'Download', dlChoose: 'Choose a download', dlWinSetup: 'Windows (installer)', dlWinPortable: 'Windows (portable, no install)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'A privacy & security toolkit: 37 tools in one hardened desktop app. Everything runs locally.',
    crbpdfD: '124 PDF tools — merge, split, compress, convert, edit, sign, protect and more. Runs on your device: PC, Android, iPhone, iPad.',
    crimsonD: 'An eye made of letters follows your mouse; click the iris for a menu with a PC optimizer (also onto a USB stick), processes, apps, research and homepages.',
    unitsD: 'Convert length, weight, temperature, volume, area, speed, time and data.', passwordsD: 'Strong random passwords and PINs, made on your own device.', timerD: 'A stopwatch with laps and a countdown that rings.', notesD: 'Quick notes that save as you type and stay in your browser.', splitD: 'Share a bill and the tip so the total is always covered.', typingD: 'Test your typing speed and accuracy.', web: 'Web · phone, tablet, PC' },

  de: { _n: 'Deutsch', language: 'Sprache', more: 'Weitere Sprachen (Google Übersetzer)…',
    moreNote: 'Das öffnet die Seite über Google Übersetzer, Google sieht also diese Seite. Weiter?',
    projects: 'Projekte', learning: 'Lernen', research: 'Forschung', games: 'Spiele',
    dark: 'Dunkelmodus', light: 'Hellmodus',
    intro: 'Apps von CRB — im Browser nutzen oder für den eigenen Computer herunterladen. Weitere folgen bald.',
    open: 'Öffnen', github: 'GitHub', made: 'Gemacht von CRB mit Claude.', source: 'Quelle',
    download: 'Herunterladen', dlChoose: 'Download wählen', dlWinSetup: 'Windows (Installer)', dlWinPortable: 'Windows (portabel, ohne Installation)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (ZIP)',
    crbhubD: 'Ein Werkzeugkasten für Privatsphäre und Sicherheit: 37 Werkzeuge in einer abgesicherten Desktop-App. Alles läuft lokal.',
    crbpdfD: '124 PDF-Werkzeuge – zusammenfügen, teilen, komprimieren, umwandeln, bearbeiten, unterschreiben, schützen und mehr. Läuft auf deinem Gerät: PC, Android, iPhone, iPad.',
    crimsonD: 'Ein Auge aus Buchstaben folgt deiner Maus; klick auf die Iris für ein Menü mit PC-Optimierer (auch auf USB-Stick), Prozessen, Apps, Research und Homepages.',
    unitsD: 'Länge, Gewicht, Temperatur, Volumen, Fläche, Tempo, Zeit und Daten umrechnen.', passwordsD: 'Starke Zufallspasswörter und PINs, erzeugt auf deinem eigenen Gerät.', timerD: 'Stoppuhr mit Runden und ein Countdown, der klingelt.', notesD: 'Schnelle Notizen, die beim Tippen speichern und im Browser bleiben.', splitD: 'Rechnung und Trinkgeld teilen, so dass die Summe immer gedeckt ist.', typingD: 'Teste deine Tippgeschwindigkeit und Genauigkeit.', web: 'Web · Handy, Tablet, PC' },

  tr: { _n: 'Türkçe', language: 'Dil', more: 'Daha fazla dil (Google Çeviri)…',
    moreNote: 'Bu, sayfayı Google Çeviri üzerinden açar; Google bu sayfayı görür. Devam edilsin mi?',
    projects: 'Projeler', learning: 'Öğrenme', research: 'Araştırma', games: 'Oyunlar',
    dark: 'Koyu mod', light: 'Açık mod',
    intro: 'CRB uygulamaları — tarayıcında kullan ya da bilgisayarına indir. Yakında daha fazlası.',
    open: 'Aç', github: 'GitHub', made: 'CRB tarafından Claude ile yapıldı.', source: 'Kaynak',
    download: 'İndir', dlChoose: 'İndirme seç', dlWinSetup: 'Windows (kurulum)', dlWinPortable: 'Windows (taşınabilir, kurulumsuz)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'Bir gizlilik ve güvenlik araç kutusu: güçlendirilmiş tek bir masaüstü uygulamasında 37 araç. Her şey yerel çalışır.',
    crbpdfD: '124 PDF aracı — birleştir, böl, sıkıştır, dönüştür, düzenle, imzala, koru ve daha fazlası. Cihazında çalışır: PC, Android, iPhone, iPad.',
    crimsonD: 'Harflerden oluşan bir göz fareni takip eder; menü için irise tıkla: PC optimize edici (USB belleğe de), işlemler, uygulamalar, araştırmalar ve ana sayfalar.',
    unitsD: 'Uzunluk, ağırlık, sıcaklık, hacim, alan, hız, zaman ve veri dönüştür.', passwordsD: 'Kendi cihazında üretilen güçlü rastgele şifreler ve PIN’ler.', timerD: 'Turlu kronometre ve çalan geri sayım.', notesD: 'Yazarken kaydedilen ve tarayıcında kalan hızlı notlar.', splitD: 'Hesabı ve bahşişi paylaş; toplam her zaman karşılanır.', typingD: 'Yazma hızını ve doğruluğunu test et.', web: 'Web · telefon, tablet, PC' },

  es: { _n: 'Español', language: 'Idioma', more: 'Más idiomas (Google Translate)…',
    moreNote: 'Esto abre la página a través de Google Translate, así que Google verá esta página. ¿Continuar?',
    projects: 'Proyectos', learning: 'Aprender', research: 'Investigación', games: 'Juegos',
    dark: 'Modo oscuro', light: 'Modo claro',
    intro: 'Apps de CRB — úsalas en tu navegador o descárgalas para tu ordenador. Pronto habrá más.',
    open: 'Abrir', github: 'GitHub', made: 'Hecho por CRB con Claude.', source: 'Código',
    download: 'Descargar', dlChoose: 'Elige una descarga', dlWinSetup: 'Windows (instalador)', dlWinPortable: 'Windows (portátil, sin instalar)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'Una caja de herramientas de privacidad y seguridad: 37 herramientas en una app de escritorio reforzada. Todo se ejecuta en local.',
    crbpdfD: '124 herramientas PDF: unir, dividir, comprimir, convertir, editar, firmar, proteger y más. Funciona en tu dispositivo: PC, Android, iPhone, iPad.',
    crimsonD: 'Un ojo hecho de letras sigue tu ratón; haz clic en el iris para abrir un menú con optimizador de PC (también en un USB), procesos, apps, investigación y páginas.',
    unitsD: 'Convierte longitud, peso, temperatura, volumen, área, velocidad, tiempo y datos.', passwordsD: 'Contraseñas y PIN aleatorios y fuertes, creados en tu propio dispositivo.', timerD: 'Cronómetro con vueltas y una cuenta atrás que suena.', notesD: 'Notas rápidas que se guardan al escribir y quedan en tu navegador.', splitD: 'Reparte la cuenta y la propina para que el total siempre quede cubierto.', typingD: 'Mide tu velocidad y precisión al escribir.', web: 'Web · móvil, tableta, PC' },

  fr: { _n: 'Français', language: 'Langue', more: 'Plus de langues (Google Traduction)…',
    moreNote: 'Cela ouvre la page via Google Traduction : Google verra cette page. Continuer ?',
    projects: 'Projets', learning: 'Apprendre', research: 'Recherche', games: 'Jeux',
    dark: 'Mode sombre', light: 'Mode clair',
    intro: 'Applications de CRB — utilisez-les dans votre navigateur ou téléchargez-les pour votre ordinateur. D’autres à venir.',
    open: 'Ouvrir', github: 'GitHub', made: 'Fait par CRB avec Claude.', source: 'Source',
    download: 'Télécharger', dlChoose: 'Choisir un téléchargement', dlWinSetup: 'Windows (installateur)', dlWinPortable: 'Windows (portable, sans installation)', dlAndroid: 'Android (APK)', dlWinZip: 'Windows (zip)',
    crbhubD: 'Une boîte à outils de confidentialité et de sécurité : 37 outils dans une application de bureau renforcée. Tout fonctionne en local.',
    crbpdfD: '124 outils PDF : fusionner, diviser, compresser, convertir, modifier, signer, protéger et plus. Fonctionne sur votre appareil : PC, Android, iPhone, iPad.',
    crimsonD: 'Un œil fait de lettres suit ta souris ; clique sur l’iris pour un menu avec optimiseur de PC (aussi sur clé USB), processus, apps, recherche et pages d’accueil.',
    unitsD: 'Convertis longueur, poids, température, volume, surface, vitesse, temps et données.', passwordsD: 'Mots de passe et codes PIN aléatoires et solides, créés sur ton appareil.', timerD: 'Un chronomètre avec tours et un compte à rebours qui sonne.', notesD: 'Des notes rapides, enregistrées pendant la frappe, qui restent dans ton navigateur.', splitD: 'Partage l’addition et le pourboire pour que le total soit toujours couvert.', typingD: 'Teste ta vitesse de frappe et ta précision.', web: 'Web · téléphone, tablette, PC' },

  it: { _n: 'Italiano' }, pt: { _n: 'Português' }, nl: { _n: 'Nederlands' }, pl: { _n: 'Polski' },
  ru: { _n: 'Русский' }, uk: { _n: 'Українська' }, ar: { _n: 'العربية', _rtl: true }, fa: { _n: 'فارسی', _rtl: true },
  hi: { _n: 'हिन्दी' }, zh: { _n: '中文' }, ja: { _n: '日本語' }, ko: { _n: '한국어' },
  id: { _n: 'Bahasa Indonesia' }, vi: { _n: 'Tiếng Việt' }, sv: { _n: 'Svenska' }
};

/* The apps shown on the hub. Add a new one here (and a description key above). */
window.CRB_APPS = [
  { id: 'crimson', name: 'Crimson', tag: 'crimsonD', url: '/apps/crimson/', repo: 'https://github.com/brknue/apps/tree/main/crimson', plat: 'Windows',
    downloads: [{ k: 'dlWinZip', url: 'https://github.com/brknue/apps/releases/download/crimson-v1.2.1/Crimson-Windows-1.2.1.zip' }] },
  { id: 'crbhub', name: 'CrbHub', tag: 'crbhubD', url: '/apps/crbhub/', repo: 'https://github.com/brknue/crbhub', plat: 'Windows',
    downloads: [{ k: 'dlWinZip', url: 'https://github.com/brknue/crbhub/releases/latest/download/CrbHub-Windows.zip' }] },
  { id: 'crbpdf', name: 'CrbPDF', tag: 'crbpdfD', url: '/apps/crbpdf/', repo: 'https://github.com/brknue/apps/tree/main/crbpdf', plat: 'Web · Windows · Android · iPhone/iPad',
    downloads: [{ k: 'dlWinSetup', url: 'https://github.com/brknue/apps/releases/download/crbpdf-v1.0.0/CrbPDF-Setup-1.0.0.exe' }, { k: 'dlWinPortable', url: 'https://github.com/brknue/apps/releases/download/crbpdf-v1.0.0/CrbPDF-Portable-1.0.0.exe' }, { k: 'dlAndroid', url: 'https://github.com/brknue/apps/releases/download/crbpdf-v1.0.0/CrbPDF-Android-1.0.0.apk' }] },
  { id: 'units', name: 'Units', tag: 'unitsD', url: '/apps/units/', repo: 'https://github.com/brknue/apps/tree/main/units', platKey: 'web' },
  { id: 'passwords', name: 'Passwords', tag: 'passwordsD', url: '/apps/passwords/', repo: 'https://github.com/brknue/apps/tree/main/passwords', platKey: 'web' },
  { id: 'timer', name: 'Timer', tag: 'timerD', url: '/apps/timer/', repo: 'https://github.com/brknue/apps/tree/main/timer', platKey: 'web' },
  { id: 'notes', name: 'Notes', tag: 'notesD', url: '/apps/notes/', repo: 'https://github.com/brknue/apps/tree/main/notes', platKey: 'web' },
  { id: 'split', name: 'Split', tag: 'splitD', url: '/apps/split/', repo: 'https://github.com/brknue/apps/tree/main/split', platKey: 'web' },
  { id: 'typing', name: 'Typing', tag: 'typingD', url: '/apps/typing/', repo: 'https://github.com/brknue/apps/tree/main/typing', platKey: 'web' }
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
