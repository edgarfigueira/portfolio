/* ==========================================================================
   Multilingual 118-Element Names & Scientific Profiles (js/elements-i18n.js)
   Languages: pt, es, en, de, fr, it, no, zh
   Hydrates el.names, el.descs, and el.searchBlob onto window.ELEMENTS
   ========================================================================== */

(function () {
  var NAMES = {
    es: [
      'Hidrógeno','Helio','Litio','Berilio','Boro','Carbono','Nitrógeno','Oxígeno','Flúor','Neón',
      'Sodio','Magnesio','Aluminio','Silicio','Fósforo','Azufre','Cloro','Argón','Potasio','Calcio',
      'Escandio','Titanio','Vanadio','Cromo','Manganeso','Hierro','Cobalto','Níquel','Cobre','Cinc',
      'Galio','Germanio','Arsénico','Selenio','Bromo','Kriptón','Rubidio','Estroncio','Itrio','Circonio',
      'Niobio','Molibdeno','Tecnecio','Rutenio','Rodio','Paladio','Plata','Cadmio','Indio','Estaño',
      'Antimonio','Telurio','Yodo','Xenón','Cesio','Bario','Lantano','Cerio','Praseodimio','Neodimio',
      'Prometio','Samario','Europio','Gadolinio','Terbio','Disprosio','Holmio','Erbio','Tulio','Iterbio',
      'Lutecio','Hafnio','Tántalo','Wolframio','Renio','Osmio','Iridio','Platino','Oro','Mercurio',
      'Talio','Plomo','Bismuto','Polonio','Astato','Radón','Francio','Radio','Actinio','Torio',
      'Protactinio','Uranio','Neptunio','Plutonio','Americio','Curio','Berkelio','Californio','Einstenio','Fermio',
      'Mendelevio','Nobelio','Laurencio','Rutherfordio','Dubnio','Seaborgio','Bohrio','Hasio','Meitnerio','Darmstatio',
      'Roentgenio','Copernicio','Nihonio','Flerovio','Moscovio','Livermorio','Teneso','Oganesón'
    ],
    de: [
      'Wasserstoff','Helium','Lithium','Beryllium','Bor','Kohlenstoff','Stickstoff','Sauerstoff','Fluor','Neon',
      'Natrium','Magnesium','Aluminium','Silicium','Phosphor','Schwefel','Chlor','Argon','Kalium','Calcium',
      'Scandium','Titan','Vanadium','Chrom','Mangan','Eisen','Cobalt','Nickel','Kupfer','Zink',
      'Gallium','Germanium','Arsen','Selen','Brom','Krypton','Rubidium','Strontium','Yttrium','Zirconium',
      'Niob','Molybdän','Technetium','Ruthenium','Rhodium','Palladium','Silber','Cadmium','Indium','Zinn',
      'Antimon','Tellur','Iod','Xenon','Caesium','Barium','Lanthan','Cer','Praseodym','Neodym',
      'Promethium','Samarium','Europium','Gadolinium','Terbium','Dysprosium','Holmium','Erbium','Thulium','Ytterbium',
      'Lutetium','Hafnium','Tantal','Wolfram','Rhenium','Osmium','Iridium','Platin','Gold','Quecksilber',
      'Thallium','Blei','Bismut','Polonium','Astat','Radon','Francium','Radium','Actinium','Thorium',
      'Protactinium','Uran','Neptunium','Plutonium','Americium','Curium','Berkelium','Californium','Einsteinium','Fermium',
      'Mendelevium','Nobelium','Lawrencium','Rutherfordium','Dubnium','Seaborgium','Bohrium','Hassium','Meitnerium','Darmstadtium',
      'Roentgenium','Copernicium','Nihonium','Flerovium','Moscovium','Livermorium','Tenness','Oganesson'
    ],
    fr: [
      'Hydrogène','Hélium','Lithium','Béryllium','Bore','Carbone','Azote','Oxygène','Fluor','Néon',
      'Sodium','Magnésium','Aluminium','Silicium','Phosphore','Soufre','Chlore','Argon','Potassium','Calcium',
      'Scandium','Titane','Vanadium','Chrome','Manganèse','Fer','Cobalt','Nickel','Cuivre','Zinc',
      'Gallium','Germanium','Arsenic','Sélénium','Brome','Krypton','Rubidium','Strontium','Yttrium','Zirconium',
      'Niobium','Molybdène','Technétium','Ruthénium','Rhodium','Palladium','Argent','Cadmium','Indium','Étain',
      'Antimoine','Tellure','Iode','Xénon','Césium','Baryum','Lanthane','Cérium','Praséodyme','Néodyme',
      'Prométhium','Samarium','Europium','Gadolinium','Terbium','Dysprosium','Holmium','Erbium','Thulium','Ytterbium',
      'Lutécium','Hafnium','Tantale','Tungstène','Rhénium','Osmium','Iridium','Platine','Or','Mercure',
      'Thallium','Plomb','Bismuth','Polonium','Astate','Radon','Francium','Radium','Actinium','Thorium',
      'Protactinium','Uranium','Neptunium','Plutonium','Américium','Curium','Berkélium','Californium','Einsteinium','Fermium',
      'Mendélévium','Nobélium','Lawrencium','Rutherfordium','Dubnium','Seaborgium','Bohrium','Hassium','Meitnérium','Darmstadtium',
      'Roentgenium','Copernicium','Nihonium','Flérovium','Moscovium','Livermorium','Tennesse','Oganesson'
    ],
    it: [
      'Idrogeno','Elio','Litio','Berillio','Boro','Carbonio','Azoto','Ossigeno','Fluoro','Neon',
      'Sodio','Magnesio','Alluminio','Silicio','Fosforo','Zolfo','Cloro','Argon','Potassio','Calcio',
      'Scandio','Titanio','Vanadio','Cromo','Manganese','Ferro','Cobalto','Nichel','Rame','Zinco',
      'Gallio','Germanio','Arsenico','Selenio','Bromo','Cripton','Rubidio','Stronzio','Ittrio','Zirconio',
      'Niobio','Molibdeno','Tecnezio','Rutenio','Rodio','Palladio','Argento','Cadmio','Indio','Stagno',
      'Antimonio','Tellurio','Iodio','Xenon','Cesio','Bario','Lantanio','Cerio','Praseodimio','Neodimio',
      'Promezio','Samario','Europio','Gadolinio','Terbio','Disprosio','Olmio','Erbio','Tulio','Itterbio',
      'Lutezio','Afnio','Tantalio','Tungsteno','Renio','Osmio','Iridio','Platino','Oro','Mercurio',
      'Tallio','Piombo','Bismuto','Polonio','Astato','Radon','Francio','Radio','Attinio','Torio',
      'Protoattinio','Uranio','Nettunio','Plutonio','Americio','Curio','Berkelio','Californio','Einsteinio','Fermio',
      'Mendelevio','Nobelio','Laurenzio','Rutherfordio','Dubnio','Seaborgio','Bohrio','Hassio','Meitnerio','Darmstadtio',
      'Roentgenio','Copernicio','Nihonio','Flerovio','Moscovio','Livermorio','Tennesso','Oganesson'
    ],
    no: [
      'Hydrogen','Helium','Litium','Beryllium','Bor','Karbon','Nitrogen','Oksygen','Fluor','Neon',
      'Natrium','Magnesium','Aluminium','Silisium','Fosfor','Svovel','Klor','Argon','Kalium','Kalsium',
      'Scandium','Titan','Vanadium','Krom','Mangan','Jern','Kobolt','Nikkel','Kobber','Sink',
      'Gallium','Germanium','Arsen','Selen','Brom','Krypton','Rubidium','Strontium','Yttrium','Zirkonium',
      'Niob','Molybden','Technetium','Ruthenium','Rhodium','Palladium','Sølv','Kadmium','Indium','Tinn',
      'Antimon','Tellur','Jod','Xenon','Cesium','Barium','Lantan','Cerium','Praseodym','Neodym',
      'Promethium','Samarium','Europium','Gadolinium','Terbium','Dysprosium','Holmium','Erbium','Thulium','Ytterbium',
      'Lutetium','Hafnium','Tantal','Wolfram','Rhenium','Osmium','Iridium','Platina','Gull','Kvikksølv',
      'Thallium','Bly','Vismut','Polonium','Astat','Radon','Francium','Radium','Actinium','Thorium',
      'Protactinium','Uran','Neptunium','Plutonium','Americium','Curium','Berkelium','Californium','Einsteinium','Fermium',
      'Mendelevium','Nobelium','Lawrencium','Rutherfordium','Dubnium','Seaborgium','Bohrium','Hassium','Meitnerium','Darmstadtium',
      'Røntgenium','Copernicium','Nihonium','Flerovium','Moscovium','Livermorium','Tenness','Oganesson'
    ],
    zh: [
      '氢','氦','锂','铍','硼','碳','氮','氧','氟','氖',
      '钠','镁','铝','硅','磷','硫','氯','氩','钾','钙',
      '钪','钛','钒','铬','锰','铁','钴','镍','铜','锌',
      '镓','锗','砷','硒','溴','氪','铷','锶','钇','锆',
      '铌','钼','锝','钌','铑','钯','银','镉','铟','锡',
      '锑','碲','碘','氙','铯','钡','镧','铈','镨','钕',
      '钷','钐','铕','钆','铽','镝','钬','铒','铥','镱',
      '镥','铪','钽','钨','铼','锇','铱','铂','金','汞',
      '铊','铅','铋','钋','砹','氡','钫','镭','锕','钍',
      '镤','铀','镎','钚','镅','锔','锫','锎','锿','镄',
      '钔','锘','铹','𬬻','𬭊','𬭳','𬭛','𬭶','𬭩','𫟼',
      '𬬭','鎶','鿭','𫓧','镆','𫟷','鿬','鿫'
    ]
  };

  // Curated highlights for flagship geochronology, cosmogenic & benchmark elements
  var HIGHLIGHTS = {
    1: {
      es: 'Elemento más ligero y combustible estelar primordial; forma enlaces covalentes y puentes de hidrógeno esenciales en el agua y la química orgánica.',
      de: 'Leichtestes Element und primärer Sternbrennstoff; bildet kovalente Bindungen und Wasserstoffbrücken in Wasser und organischer Materie.',
      fr: 'Élément le plus léger et combustible stellaire primaire ; forme des liaisons covalentes et des ponts hydrogène essentiels à l’eau et au vivant.',
      it: 'Elemento più leggero e combustibile stellare primario; forma legami covalenti e ponti a idrogeno fondamentali nell’acqua e nella chimica organica.',
      no: 'Det letteste grunnstoffet og stjernenes primære brensel; danner kovalente bindinger og hydrogenbindinger i vann og organisk kjemi.',
      zh: '宇宙中最轻的元素与恒星核聚变的主要燃料；在水分子与有机生物化学中形成关键的共价键与氢键。'
    },
    2: {
      es: 'Su capa cerrada 1s² le confiere inercia química extrema; las partículas α (núcleos de ⁴He) constituyen subestructuras en núcleos agrupados.',
      de: 'Abgeschlossene 1s²-Schale bewirkt chemische Inertheit; α-Teilchen (⁴He-Kerne) bilden stabile Cluster-Bausteine in leichten Atomkernen.',
      fr: 'Sa couche 1s² saturée le rend chimiquement inerte ; les particules α (noyaux ⁴He) servent de briques d’agrégats dans les noyaux légers.',
      it: 'Il guscio chiuso 1s² lo rende chimicamente inerte; le particelle α (nuclei di ⁴He) formano sottostrutture a cluster nei nuclei leggeri.',
      no: 'Lukket 1s²-skall gir kjemisk treghet; α-partikler (⁴He-kjerner) inngår som klyngebyggesteiner i lette atomkjerner.',
      zh: '闭合的 1s² 壳层使其具有极高化学惰性；α 粒子（⁴He 核）亦是轻核中典型的集团结构基元。'
    },
    3: {
      es: 'Metal sólido más ligero; el isótopo exótico ¹¹Li exhibe un célebre halo de dos neutrones y sus iones impulsan baterías de alta densidad energética.',
      de: 'Leichtestes festes Metall; das exotische Isotop ¹¹Li zeigt einen berühmten Zwei-Neutronen-Halo, Li⁺-Ionen treiben moderne Akkumulatoren an.',
      fr: 'Métal solide le plus léger ; l’isotope exotique ¹¹Li présente un célèbre halo à deux neutrons et Li⁺ alimente les batteries haute densité.',
      it: 'Metallo solido più leggero; l’isotopo esotico ¹¹Li mostra un celebre alone a due neutroni e gli ioni Li⁺ alimentano batterie ad alta energia.',
      no: 'Det letteste faste metallet; ¹¹Li viser en berømt to-nøytronhalo, og Li⁺-ioner driver moderne oppladbare batterier.',
      zh: '最轻的固态金属；奇异同位素 ¹¹Li 具有著名的双中子晕结构，锂离子广泛用于高能量密度电池。'
    },
    4: {
      es: 'Metal ligero transparente a rayos X; el nucleido cosmogénico ¹⁰Be posee estructura nuclear 2α+2n y data exposiciones glaciares cuaternarias.',
      de: 'Röntgentransparentes Leichtmetall; das kosmogene Nuklid ¹⁰Be bildet einen 2α+2n-Clusterkern zur Datierung glazialer Oberflächen (CRE).',
      fr: 'Métal léger transparent aux rayons X ; le nucléide cosmogénique ¹⁰Be forme un noyau dimère 2α+2n clé pour la datation d’exposition glaciaire.',
      it: 'Metallo leggero trasparente ai raggi X; il nuclide cosmogenico ¹⁰Be forma un nucleo 2α+2n fondamentale per la datazione glaciale (CRE).',
      no: 'Lettmetall transparent for røntgenstråler; det kosmogene nuklidet ¹⁰Be danner en 2α+2n-klyngekjerne brukt til glasial eksponeringsdatering.',
      zh: '对 X 射线透明的轻质金属；宇宙成因核素 ¹⁰Be 呈典型的 2α+2n 集团核结构，是冰川暴露年代测定（CRE）的核心核素。'
    },
    6: {
      es: 'La hibridación sp/sp²/sp³ genera diamante, grafeno y química orgánica; el ¹⁴C (3α+2n) permite la datación por radiocarbono hasta ~55 ka.',
      de: 'sp/sp²/sp³-Hybridisierung erzeugt Diamant, Graphen und organische Chemie; kosmogenes ¹⁴C (3α+2n) ermöglicht Radiokarbondatierung bis ~55 ka.',
      fr: 'L’hybridation sp/sp²/sp³ engendre diamant, graphène et chimie du vivant ; le ¹⁴C (3α+2n) permet la datation radiocarbone jusqu’à ~55 ka.',
      it: 'L’ibridazione sp/sp²/sp³ genera diamante, grafene e chimica organica; il ¹⁴C (3α+2n) consente la datazione al radiocarbonio fino a ~55 ka.',
      no: 'sp/sp²/sp³-hybridisering skaper diamant, grafen og organisk liv; kosmogent ¹⁴C (3α+2n) muliggjør radiokarbondatering tilbake til ~55 ka.',
      zh: 'sp/sp²/sp³ 杂化造就金刚石、石墨烯与有机生命；呈 3α+2n 结构的宇宙成因 ¹⁴C 可实现约 5.5 万年内的放射性碳测年。'
    },
    13: {
      es: 'Metal más abundante de la corteza; el par cosmogénico ²⁶Al/¹⁰Be en cuarzo permite datar enterramientos sedimentarios y cuevas hasta ~5 Ma.',
      de: 'Häufigstes Krustenmetall; das kosmogene Paar ²⁶Al/¹⁰Be in Quarz datiert Sedimentbegrabung und Höhlenablagerungen bis ~5 Ma.',
      fr: 'Métal le plus abondant de la croûte ; le couple cosmogénique ²⁶Al/¹⁰Be dans le quartz date l’enfouissement sédimentaire jusqu’à ~5 Ma.',
      it: 'Metallo più abbondante nella crosta; la coppia cosmogenica ²⁶Al/¹⁰Be nel quarzo data il seppellimento di sedimenti fino a ~5 Ma.',
      no: 'Vanligste metall i jordskorpen; det kosmogene paret ²⁶Al/¹⁰Be i kvarts daterer sedimentbegravelse opptil ~5 Ma.',
      zh: '地壳中含量最丰富的金属；石英中的宇宙成因 ²⁶Al/¹⁰Be 核素对可用于测定长达约 500 万年的沉积埋藏年龄。'
    },
    14: {
      es: 'Semiconductor de banda prohibida 1,12 eV base de la microelectrónica; el cuarzo (SiO₂) es el dosímetro mineral principal en datación OSL y CRE.',
      de: 'Halbleiter mit 1,12 eV Bandlücke als Basis der Mikroelektronik; Quarz (SiO₂) dient als Hauptdosimeter für OSL- und kosmogene CRE-Datierung.',
      fr: 'Semi-conducteur (gap 1,12 eV) pilier de la microélectronique ; le quartz (SiO₂) est le dosimètre minéral de référence en datation OSL et CRE.',
      it: 'Semiconduttore (gap 1,12 eV) base della microelettronica; il quarzo (SiO₂) è il principale dosimetro minerale per datazioni OSL e CRE.',
      no: 'Halvleder med 1,12 eV båndgap som bærer mikroelektronikken; kvarts (SiO₂) er hovedmineralet for både OSL- og CRE-datering.',
      zh: '禁带宽度 1.12 eV 的微电子核心半导体；石英（SiO₂）同时是光释光测年（OSL）与宇宙成因核素（CRE）的核心矿物载体。'
    },
    17: {
      es: 'Halógeno reactivo; el radionucleido cosmogénico ³⁶Cl permite datar superficies de roca carbonatada, fallas sísmicas y basaltos jóvenes.',
      de: 'Reaktives Halogen; kosmogenes ³⁶Cl datiert Kalksteinoberflächen, Moränenblöcke und junge vulkanische Basalte.',
      fr: 'Halogène réactif ; le radionucléide cosmogénique ³⁶Cl date les surfaces calcaires, escarpements de faille et basaltes quaternaires.',
      it: 'Alogeno reattivo; il radionuclide cosmogenico ³⁶Cl data superfici carbonatiche, scarpate di faglia e basalti quaternari.',
      no: 'Reaktivt halogen; kosmogent ³⁶Cl brukes til eksponeringsdatering av kalkstein, forkastninger og unge basalter.',
      zh: '高活性卤素；宇宙成因核素 ³⁶Cl 广泛用于碳酸盐岩暴露面、活动断层陡坎及年轻玄武岩的定年。'
    },
    19: {
      es: 'Metal alcalino reactivo; la desintegración de ⁴⁰K aporta gran parte de la tasa de dosis ambiental β y γ en la datación por luminiscencia (OSL/IRSL).',
      de: 'Reaktives Alkalimetall; der Zerfall von ⁴⁰K liefert einen Großteil der natürlichen β/γ-Umgebungsdosisleistung bei der OSL/IRSL-Datierung.',
      fr: 'Métal alcalin réactif ; la désintégration du ⁴⁰K fournit une part majeure du débit de dose β/γ environnemental en datation OSL/IRSL.',
      it: 'Metallo alcalino reattivo; il decadimento del ⁴⁰K fornisce gran parte del rateo di dose ambientale β/γ nella datazione OSL/IRSL.',
      no: 'Reaktivt alkalimetall; nedbrytning av ⁴⁰K står for en stor andel av naturlig β/γ-doserate ved OSL- og IRSL-datering.',
      zh: '活泼碱金属；天然放射性 ⁴⁰K 的衰变贡献了沉积物光释光测年（OSL/IRSL）中主要的环境 β 与 γ 剂量率。'
    },
    40: {
      es: 'Metal refractario de baja captura neutrónica; el circón (ZrSiO₄) conserva las edades geocronológicas U–Pb más antiguas de la Tierra (>4,3 Ga).',
      de: 'Refraktärmetall mit geringem Neutroneneinfang; Zirkon (ZrSiO₄) bewahrt die ältesten U–Pb-Geochronologie-Archive der Erde (>4,3 Ga).',
      fr: 'Métal réfractaire ; le minéral zircon (ZrSiO₄) préserve les plus anciennes archives géochronologiques U–Pb de la croûte terrestre (>4,3 Ga).',
      it: 'Metallo refrattario; lo zircone (ZrSiO₄) conserva i più antichi archivi geocronologici U–Pb della crosta terrestre (>4,3 Ga).',
      no: 'Ildfast metall; mineralet zirkon (ZrSiO₄) bevarer jordens eldste U–Pb-geokronologiske arkiver (>4,3 Ga).',
      zh: '低中子吸收难熔金属；硅酸锆（锆石 ZrSiO₄）保存了地球最古老的 U–Pb 同位素年代学记录（>43 亿年）。'
    },
    74: {
      es: 'Posee el punto de fusión más alto de todos los metales puros (3695 K) gracias al fuerte enlace covalente-metálico de sus orbitales 5d.',
      de: 'Besitzt den höchsten Schmelzpunkt aller reinen Metalle (3695 K) infolge starker 5d-Metallbindungen; bildet extrem harte Wolframcarbide.',
      fr: 'Possède le point de fusion le plus élevé de tous les métaux purs (3695 K) grâce à ses fortes liaisons 5d ; forme des carbures ultra-durs.',
      it: 'Presenta il punto di fusione più alto tra tutti i metalli puri (3695 K) grazie ai forti legami 5d; forma carburi ultra-duri (WC).',
      no: 'Har det høyeste smeltepunktet av alle rene metaller (3695 K) på grunn av sterke 5d-bindinger; danner ekstremt hardt wolframkarbid.',
      zh: '所有纯金属中熔点最高（3695 K），源于强烈的 5d 共价金属键，可形成超硬碳化钨材料。'
    },
    79: {
      es: 'La contracción relativista del orbital 6s desplaza la absorción óptica hacia el azul, otorgando al oro su brillo amarillo e inercia noble.',
      de: 'Relativistische 6s-Kontraktion verschiebt die optische Absorption ins Blaue und verleiht Gold seinen gelben Glanz sowie chemische Edelheit.',
      fr: 'La contraction relativiste de l’orbitale 6s décale l’absorption vers le bleu, conférant à l’or son éclat jaune et son inertie chimique.',
      it: 'La contrazione relativistica dell’orbitale 6s sposta l’assorbimento nel blu, conferendo all’oro la tipica lucentezza gialla e nobiltà chimica.',
      no: 'Relativistisk kontraksjon av 6s-orbitalen forskyver lysabsorpsjonen mot blått og gir gull sin gule glans og edle karakter.',
      zh: '相对论效应引起的 6s 轨道收缩与 5d 扩张使吸收边移向蓝光区，赋予黄金独特的黄色金属光泽与化学惰性。'
    },
    90: {
      es: 'Actínido fértil ~3 veces más abundante que el uranio; la cadena de ²³²Th aporta radiación α, β y γ clave en dosimetría OSL.',
      de: 'Brütbares Actinoid; die ²³²Th-Zerfallsreihe liefert einen wesentlichen Beitrag zur natürlichen α-, β- und γ-Dosisleistung in Sedimenten.',
      fr: 'Actinide fertile trois fois plus abondant que l’uranium ; la chaîne du ²³²Th contribue fortement au débit de dose naturel en datation OSL.',
      it: 'Attinide fertile tre volte più abbondante dell’uranio; la serie del ²³²Th contribuisce in modo decisivo alla dose ambientale OSL.',
      no: 'Fertilt aktinid tre ganger vanligere enn uran; ²³²Th-serien gir et vesentlig bidrag til naturlig doserate i OSL-datering.',
      zh: '地壳丰度约为铀三倍的锕系元素；²³²Th 衰变链是光释光测年（OSL）环境辐射剂量率的重要来源。'
    },
    92: {
      es: 'El ²³⁵U sostiene la fisión nuclear; las cadenas de ²³⁸U/²³⁴U fundamentan la geocronología U–Pb, series U–Th y dosimetría ambiental OSL.',
      de: 'Spaltbares ²³⁵U nutzt die Kerntechnik; ²³⁸U/²³⁴U-Zerfallsketten tragen die U–Pb- und U–Th-Geochronologie sowie die OSL-Dosimetrie.',
      fr: 'Le ²³⁵U est fissile ; les chaînes ²³⁸U/²³⁴U fondent la géochronologie U–Pb, le déséquilibre U–Th et la dosimétrie naturelle OSL.',
      it: 'Il ²³⁵U è fissile; le catene ²³⁸U/²³⁴U fondano la geocronologia U–Pb, le serie U–Th e il calcolo della dose ambientale OSL.',
      no: 'Spaltbart ²³⁵U driver kjernekraft; ²³⁸U/²³⁴U-kjedene danner grunnlaget for U–Pb- og U–Th-datering samt naturlig OSL-dosimetri.',
      zh: '易裂变核素 ²³⁵U 支撑核能利用；²³⁸U/²³⁴U 衰变系是锆石 U–Pb 定年、铀系测年及 OSL 环境剂量率测算的基石。'
    }
  };

  function synthesizeDescription(el, lang) {
    if (HIGHLIGHTS[el.z] && HIGHLIGHTS[el.z][lang]) return HIGHLIGHTS[el.z][lang];
    var dict = window.PTABLE_I18N[lang];
    var nm = el.names[lang];
    var cat = dict.categories[el.cat];
    var cr = dict.crystals[el.cryst];
    var bd = dict.bands[el.band];
    var iso0 = el.iso[0];
    var isoStr = iso0.a + el.sym + ' (' + (iso0.mode === 'stable' ? dict.stableLabel.toLowerCase() : iso0.mode) + ', ' + iso0.info + ')';

    if (lang === 'es') {
      return nm + ' (Z=' + el.z + ', ' + cat.toLowerCase() + ') presenta configuración electrónica ' + el.config + ', estructura ' + cr.toLowerCase() + ' y comportamiento de ' + bd.toLowerCase() + '; su isótopo de referencia es ' + isoStr + '.';
    }
    if (lang === 'de') {
      return nm + ' (Z=' + el.z + ', ' + cat + ') besitzt die Elektronenkonfiguration ' + el.config + ', kristallisiert als ' + cr + ' und zeigt das Verhalten: ' + bd + '; Hauptisotop: ' + isoStr + '.';
    }
    if (lang === 'fr') {
      return nm + ' (Z=' + el.z + ', ' + cat.toLowerCase() + ') adopte la configuration électronique ' + el.config + ', une structure ' + cr.toLowerCase() + ' et un caractère de ' + bd.toLowerCase() + ' ; isotope principal : ' + isoStr + '.';
    }
    if (lang === 'it') {
      return nm + ' (Z=' + el.z + ', ' + cat.toLowerCase() + ') presenta configurazione elettronica ' + el.config + ', struttura ' + cr.toLowerCase() + ' e comportamento da ' + bd.toLowerCase() + '; isotopo di riferimento: ' + isoStr + '.';
    }
    if (lang === 'no') {
      return nm + ' (Z=' + el.z + ', ' + cat.toLowerCase() + ') har elektronkonfigurasjon ' + el.config + ', krystallstruktur ' + cr.toLowerCase() + ' og oppførsel som ' + bd.toLowerCase() + '; hovedisotop: ' + isoStr + '.';
    }
    if (lang === 'zh') {
      var modeZh = iso0.mode === 'stable' ? '稳定' : iso0.mode;
      return nm + '（原子序数 Z=' + el.z + '，' + cat + '）基态电子排布为 ' + el.config + '，常温结构属于' + cr + '，电子能带表现为' + bd + '；代表性同位素为 ' + iso0.a + el.sym + '（' + iso0.info + '，' + modeZh + '）。';
    }
    return el.enDesc;
  }

  window.ELEMENTS.forEach(function (el, idx) {
    el.names = {
      pt: el.pt,
      es: NAMES.es[idx],
      en: el.en,
      de: NAMES.de[idx],
      fr: NAMES.fr[idx],
      it: NAMES.it[idx],
      no: NAMES.no[idx],
      zh: NAMES.zh[idx]
    };
    el.descs = {
      pt: el.ptDesc,
      en: el.enDesc
    };
    ['es', 'de', 'fr', 'it', 'no', 'zh'].forEach(function (lang) {
      el.descs[lang] = synthesizeDescription(el, lang);
    });
    el.searchBlob = [
      el.sym, String(el.z), el.pt, el.ptAlt || '', el.en,
      NAMES.es[idx], NAMES.de[idx], NAMES.fr[idx], NAMES.it[idx], NAMES.no[idx], NAMES.zh[idx]
    ].join(' ');
  });
})();
