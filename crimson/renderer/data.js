'use strict';
// What the menus list. Everything here comes from github.com/brknue (this repo, apps, research,
// learning, games, websites). Links open in your normal browser.

const SITE = 'https://brknue.github.io/';
const R = SITE + 'research/';

window.CRB_DATA = {
  apps: [
    { name: 'CrbHub', note: 'privacy + security hub for Windows', launch: 'crbhub', url: 'https://github.com/brknue/crbhub' },
    { name: 'CrbPDF', note: '124 PDF tools, offline', launch: 'crbpdf', url: 'https://github.com/brknue/apps/releases' },
    { name: 'CrbG', note: '63 games for 1 to 10 players', url: SITE + 'games/' },
    { name: 'Learning', note: '35 tools to learn by practising', url: SITE + 'learning/' },
    { name: 'Rookstorm', note: 'chess, every variant, any Elo', url: SITE + 'Claude/rookstorm/' },
    { name: 'DIYLab', note: 'learn electronics by building', url: SITE + 'Claude/diylab/' },
    { name: 'Pixel Studio', note: 'pixel art and animation', url: SITE + 'Claude/pixel-studio/' },
    { name: 'Trailplan', note: 'plan hikes and camping trips', url: SITE + 'Claude/trailplan/' },
    { name: 'Daily', note: 'habits and focus timer', url: SITE + 'Claude/daily/' },
    { name: 'Fuel Check', note: 'calories and macros from plain text', url: SITE + 'Claude/fuel-check/' },
    { name: 'Anatomy 3D', note: 'the human body in 3D', url: SITE + 'Claude/anatomy-3d/' },
    { name: 'Physica', note: 'virtual physics lab', url: SITE + 'Claude/physica/' },
  ],
  research: {
    papers: [
      { t: "Lithium", s: "Wasser in der Atacama und wer profitiert", p: R + 'papers/Lithium_Research_Paper.pdf', e: R + 'papers/Lithium_Einfach_Erklaert.pdf' },
      { t: "Kobalt und Nickel", s: "Kleinbergbau im Kongo und Lieferkettenzertifikate", p: R + 'papers/Kobalt_Nickel_Research_Paper.pdf', e: R + 'papers/Kobalt_Nickel_Einfach_Erklaert.pdf' },
      { t: "Seltene Erden", s: "Warum „selten“? Wie abhängig ist Europa von China?", p: R + 'papers/Seltene_Erden_Research_Paper.pdf', e: R + 'papers/Seltene_Erden_Einfach_Erklaert.pdf' },
      { t: "Kupfer, Silizium und Co.", s: "Material in Windanlagen und Solarmodulen, Abraum", p: R + 'papers/Kupfer_Silizium_Research_Paper.pdf', e: R + 'papers/Kupfer_Silizium_Einfach_Erklaert.pdf' },
      { t: "Kohle und Tagebau", s: "Dörfer, Grundwasser und Rekultivierung", p: R + 'papers/Kohle_Tagebau_Research_Paper.pdf', e: R + 'papers/Kohle_Tagebau_Einfach_Erklaert.pdf' },
      { t: "Öl und Teersand", s: "Teersand in Alberta und Deepwater Horizon", p: R + 'papers/Oel_Teersand_Research_Paper.pdf', e: R + 'papers/Oel_Teersand_Einfach_Erklaert.pdf' },
      { t: "Erdgas und Fracking", s: "Risiken für Grundwasser und Erdbeben, Verbot in Deutschland", p: R + 'papers/Erdgas_Fracking_Research_Paper.pdf', e: R + 'papers/Erdgas_Fracking_Einfach_Erklaert.pdf' },
      { t: "Tiefseebergbau", s: "Ökosysteme am Meeresboden und Abbaulizenzen", p: R + 'papers/Tiefseebergbau_Research_Paper.pdf', e: R + 'papers/Tiefseebergbau_Einfach_Erklaert.pdf' },
      { t: "Batterie-Recycling", s: "Rückgewinnungsquoten und Grenzen", p: R + 'papers/Batterie_Recycling_Research_Paper.pdf', e: R + 'papers/Batterie_Recycling_Einfach_Erklaert.pdf' },
      { t: "Rohstoffgerechtigkeit", s: "Umweltlasten, Nutzen und Lieferkettengesetz", p: R + 'papers/Rohstoffgerechtigkeit_Research_Paper.pdf', e: R + 'papers/Rohstoffgerechtigkeit_Einfach_Erklaert.pdf' },
      { t: "Kleinwasserkraftwerk", s: "Bauplan mit ESP32-Steuerung, Sicherheit, Kosten und Platine", p: R + 'papers/Kleinwasserkraftwerk_Research_Paper.pdf', e: R + 'papers/Kleinwasserkraftwerk_Einfach_Erklaert.pdf' },
      { t: "Grüner Wasserstoff", s: "Elektrolyse-Ziele, Kernnetz, Importe und Kosten", p: R + 'papers/Gruener_Wasserstoff_Research_Paper.pdf', e: R + 'papers/Gruener_Wasserstoff_Einfach_Erklaert.pdf' },
      { t: "Phosphor", s: "Abhängigkeit von Marokko und China, Recycling aus Klärschlamm", p: R + 'papers/Phosphor_Research_Paper.pdf', e: R + 'papers/Phosphor_Einfach_Erklaert.pdf' },
      { t: "Sand und Kies", s: "Warum Bausand knapp wird, Mekong-Delta und Recyclingbeton", p: R + 'papers/Sand_Kies_Research_Paper.pdf', e: R + 'papers/Sand_Kies_Einfach_Erklaert.pdf' },
    ],
    tools: [
      { name: 'Plain Wiki', note: 'any Wikipedia article made easy', url: SITE + 'Claude/plain-wiki/' },
      { name: 'Know', note: 'check claims against Wikipedia', url: SITE + 'Claude/verity/' },
      { name: 'All papers', note: 'brknue.github.io/research', url: SITE + 'research/' },
    ],
  },
  homepages: [
    { name: 'plain', note: 'every CRB project', url: SITE + 'Claude/' },
    { name: 'Learning', note: 'brknue.github.io/learning', url: SITE + 'learning/' },
    { name: 'Games', note: 'brknue.github.io/games', url: SITE + 'games/' },
    { name: 'Research', note: 'brknue.github.io/research', url: SITE + 'research/' },
    { name: 'Websites', note: 'brknue.github.io/websites', url: SITE + 'websites/' },
    { name: 'GitHub', note: 'github.com/brknue', url: 'https://github.com/brknue' },
  ],
};
