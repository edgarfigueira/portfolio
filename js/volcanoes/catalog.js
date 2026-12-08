/**
 * Curated Global & Macaronesian Holocene Volcano Catalog (Smithsonian GVP reference).
 * Used in Historical / Catalog exploration mode and to enrich live NASA EONET / USGS HANS events.
 */

export const HOLOCENE_VOLCANOES = [
  // Portugal (Açores) & Macaronésia
  { vnum: "382080", name: "Sete Cidades", country: "Portugal (Açores)", lat: 37.87, lon: -25.78, elev: 856, type: "stratovolcano", setting: "rift", maxVei: 4, lastYear: 1880 },
  { vnum: "382090", name: "Água de Pau (Fogo)", country: "Portugal (Açores)", lat: 37.77, lon: -25.47, elev: 947, type: "stratovolcano", setting: "rift", maxVei: 5, lastYear: 1564 },
  { vnum: "382100", name: "Furnas", country: "Portugal (Açores)", lat: 37.77, lon: -25.32, elev: 805, type: "caldera", setting: "rift", maxVei: 5, lastYear: 1630 },
  { vnum: "382020", name: "Capelinhos (Faial)", country: "Portugal (Açores)", lat: 38.60, lon: -28.83, elev: 1043, type: "stratovolcano", setting: "rift", maxVei: 3, lastYear: 1958 },
  { vnum: "382030", name: "Montanha do Pico", country: "Portugal (Açores)", lat: 38.47, lon: -28.40, elev: 2351, type: "stratovolcano", setting: "rift", maxVei: 2, lastYear: 1720 },
  { vnum: "382050", name: "Santa Bárbara (Terceira)", country: "Portugal (Açores)", lat: 38.73, lon: -27.32, elev: 1021, type: "stratovolcano", setting: "rift", maxVei: 3, lastYear: 2000 },
  { vnum: "382001", name: "Banco D. João de Castro", country: "Portugal (Açores)", lat: 38.23, lon: -26.63, elev: -13, type: "submarine", setting: "rift", maxVei: 3, lastYear: 1720 },
  { vnum: "383010", name: "Cumbre Vieja (La Palma)", country: "Espanha (Canárias)", lat: 28.57, lon: -17.84, elev: 1949, type: "stratovolcano", setting: "hotspot", maxVei: 3, lastYear: 2021 },
  { vnum: "383030", name: "Teide (Tenerife)", country: "Espanha (Canárias)", lat: 28.27, lon: -16.64, elev: 3715, type: "stratovolcano", setting: "hotspot", maxVei: 3, lastYear: 1909 },
  { vnum: "383020", name: "El Hierro (Tagoro)", country: "Espanha (Canárias)", lat: 27.73, lon: -18.03, elev: 1500, type: "shield", setting: "hotspot", maxVei: 2, lastYear: 2012 },
  { vnum: "384010", name: "Pico do Fogo", country: "Cabo Verde", lat: 14.95, lon: -24.35, elev: 2829, type: "stratovolcano", setting: "hotspot", maxVei: 3, lastYear: 2015 },

  // Europa & Islândia
  { vnum: "211060", name: "Monte Etna", country: "Itália", lat: 37.75, lon: 14.99, elev: 3357, type: "stratovolcano", setting: "subduction", maxVei: 5, lastYear: 2026 },
  { vnum: "211020", name: "Vesúvio", country: "Itália", lat: 40.82, lon: 14.43, elev: 1281, type: "stratovolcano", setting: "subduction", maxVei: 5, lastYear: 1944 },
  { vnum: "211040", name: "Stromboli", country: "Itália", lat: 38.79, lon: 15.21, elev: 924, type: "stratovolcano", setting: "subduction", maxVei: 3, lastYear: 2026 },
  { vnum: "211010", name: "Campi Flegrei", country: "Itália", lat: 40.83, lon: 14.14, elev: 458, type: "caldera", setting: "subduction", maxVei: 7, lastYear: 1538 },
  { vnum: "212040", name: "Santorini (Thera)", country: "Grécia", lat: 36.40, lon: 25.40, elev: 367, type: "caldera", setting: "subduction", maxVei: 7, lastYear: 1950 },
  { vnum: "372020", name: "Eyjafjallajökull", country: "Islândia", lat: 63.63, lon: -19.62, elev: 1651, type: "stratovolcano", setting: "rift", maxVei: 4, lastYear: 2010 },
  { vnum: "371030", name: "Reykjanes / Sundhnúkur", country: "Islândia", lat: 63.88, lon: -22.42, elev: 230, type: "shield", setting: "rift", maxVei: 2, lastYear: 2025 },
  { vnum: "373010", name: "Grímsvötn", country: "Islândia", lat: 64.42, lon: -17.33, elev: 1719, type: "caldera", setting: "rift", maxVei: 4, lastYear: 2011 },

  // Américas
  { vnum: "321050", name: "Mount St. Helens", country: "EUA", lat: 46.20, lon: -122.18, elev: 2549, type: "stratovolcano", setting: "subduction", maxVei: 5, lastYear: 2008 },
  { vnum: "321120", name: "Mount Rainier", country: "EUA", lat: 46.85, lon: -121.76, elev: 4392, type: "stratovolcano", setting: "subduction", maxVei: 4, lastYear: 1894 },
  { vnum: "325010", name: "Yellowstone", country: "EUA", lat: 44.43, lon: -110.67, elev: 2805, type: "caldera", setting: "hotspot", maxVei: 8, lastYear: -640000 },
  { vnum: "332010", name: "Kīlauea", country: "EUA (Havai)", lat: 19.42, lon: -155.29, elev: 1222, type: "shield", setting: "hotspot", maxVei: 4, lastYear: 2026 },
  { vnum: "332020", name: "Mauna Loa", country: "EUA (Havai)", lat: 19.48, lon: -155.61, elev: 4170, type: "shield", setting: "hotspot", maxVei: 2, lastYear: 2022 },
  { vnum: "312030", name: "Pavlof", country: "EUA (Alasca)", lat: 55.42, lon: -161.89, elev: 2518, type: "stratovolcano", setting: "subduction", maxVei: 4, lastYear: 2022 },
  { vnum: "341090", name: "Popocatépetl", country: "México", lat: 19.02, lon: -98.62, elev: 5393, type: "stratovolcano", setting: "subduction", maxVei: 5, lastYear: 2026 },
  { vnum: "342110", name: "Fuego", country: "Guatemala", lat: 14.47, lon: -90.88, elev: 3763, type: "stratovolcano", setting: "subduction", maxVei: 4, lastYear: 2026 },
  { vnum: "352050", name: "Cotopaxi", country: "Equador", lat: -0.68, lon: -78.44, elev: 5911, type: "stratovolcano", setting: "subduction", maxVei: 5, lastYear: 2023 },
  { vnum: "353020", name: "Galápagos (Sierra Negra)", country: "Equador", lat: -0.83, lon: -91.17, elev: 1124, type: "shield", setting: "hotspot", maxVei: 3, lastYear: 2018 },
  { vnum: "357070", name: "Nevados del Chillán", country: "Chile", lat: -36.87, lon: -71.38, elev: 3180, type: "stratovolcano", setting: "subduction", maxVei: 3, lastYear: 2026 },
  { vnum: "357120", name: "Villarrica", country: "Chile", lat: -39.42, lon: -71.93, elev: 2847, type: "stratovolcano", setting: "subduction", maxVei: 3, lastYear: 2024 },
  { vnum: "357150", name: "Calbuco", country: "Chile", lat: -41.33, lon: -72.62, elev: 1974, type: "stratovolcano", setting: "subduction", maxVei: 4, lastYear: 2015 },

  // Ásia & Pacífico
  { vnum: "283030", name: "Monte Fuji", country: "Japão", lat: 35.36, lon: 138.73, elev: 3776, type: "stratovolcano", setting: "subduction", maxVei: 5, lastYear: 1707 },
  { vnum: "282080", name: "Sakurajima (Aira)", country: "Japão", lat: 31.59, lon: 130.66, elev: 1117, type: "stratovolcano", setting: "subduction", maxVei: 6, lastYear: 2026 },
  { vnum: "283110", name: "Mount Asama", country: "Japão", lat: 36.41, lon: 138.52, elev: 2568, type: "stratovolcano", setting: "subduction", maxVei: 4, lastYear: 2019 },
  { vnum: "273083", name: "Pinatubo", country: "Filipinas", lat: 15.13, lon: 120.35, elev: 1486, type: "stratovolcano", setting: "subduction", maxVei: 6, lastYear: 1993 },
  { vnum: "273070", name: "Taal", country: "Filipinas", lat: 14.00, lon: 120.99, elev: 311, type: "caldera", setting: "subduction", maxVei: 6, lastYear: 2024 },
  { vnum: "262000", name: "Krakatoa", country: "Indonésia", lat: -6.10, lon: 105.42, elev: 813, type: "caldera", setting: "subduction", maxVei: 6, lastYear: 2024 },
  { vnum: "264040", name: "Tambora", country: "Indonésia", lat: -8.25, lon: 118.00, elev: 2850, type: "stratovolcano", setting: "subduction", maxVei: 7, lastYear: 1967 },
  { vnum: "263250", name: "Merapi", country: "Indonésia", lat: -7.54, lon: 110.45, elev: 2910, type: "stratovolcano", setting: "subduction", maxVei: 4, lastYear: 2026 },
  { vnum: "263300", name: "Semeru", country: "Indonésia", lat: -8.11, lon: 112.92, elev: 3657, type: "stratovolcano", setting: "subduction", maxVei: 3, lastYear: 2026 },
  { vnum: "243040", name: "Hunga Tonga–Hunga Haʻapai", country: "Tonga", lat: -20.55, lon: -175.39, elev: 114, type: "submarine", setting: "subduction", maxVei: 6, lastYear: 2022 },
  { vnum: "241040", name: "Whakaari / White Island", country: "Nova Zelândia", lat: -37.52, lon: 177.18, elev: 321, type: "stratovolcano", setting: "subduction", maxVei: 3, lastYear: 2024 },
  { vnum: "241070", name: "Taupō", country: "Nova Zelândia", lat: -38.82, lon: 176.00, elev: 760, type: "caldera", setting: "subduction", maxVei: 8, lastYear: 232 },

  // África & Antártida
  { vnum: "223030", name: "Nyiragongo", country: "RD Congo", lat: -1.52, lon: 29.25, elev: 3470, type: "stratovolcano", setting: "rift", maxVei: 2, lastYear: 2021 },
  { vnum: "221080", name: "Erta Ale", country: "Etiópia", lat: 13.60, lon: 40.67, elev: 613, type: "shield", setting: "rift", maxVei: 2, lastYear: 2024 },
  { vnum: "390020", name: "Mount Erebus", country: "Antártida", lat: -77.53, lon: 167.17, elev: 3794, type: "stratovolcano", setting: "rift", maxVei: 2, lastYear: 2026 }
];
