export const initialProducts = [
  {id:'stand', category:'desk', name:'حامل الهاتف المكتبي', description:'حامل بزاوية مريحة للهاتف على المكتب.', price:70},
  {id:'keychain', category:'gifts', name:'ميدالية مخصصة بالاسم', description:'اختر الاسم واللون لهدية شخصية.', price:35},
  {id:'organizer', category:'desk', name:'منظم مكتب متعدد الاستخدام', description:'مساحات للأقلام والأدوات المكتبية الصغيرة.', price:65},
  {id:'gear', category:'parts', name:'ترس بلاستيكي مخصص', description:'شاركنا المقاسات للتحقق من ملاءمة القطعة.', price:120},
  {id:'vase', category:'desk', name:'مزهرية حلزونية', description:'قطعة ديكور بملمس حلزوني للزهور الجافة.', price:null},
  {id:'car', category:'auto', name:'حامل الهاتف للسيارة', description:'حامل قابل للتعديل مع قاعدة تثبيت.', price:89}
];

export const printerProducts = [
  {id:'printer-ender-3-v3-se', price:2590, category:'fdm', name:'Creality Ender-3 V3 SE', description:'طابعة خيوط بإطار مفتوح وتسوية تلقائية، مناسبة لبداية الطباعة ثلاثية الأبعاد.'},
  {id:'printer-a1-combo', price:6390, category:'fdm', name:'طابعة خيوط احترافية', description:'طابعة خيوط مفتوحة بتصميم مناسب للمشاريع المتعددة الألوان.'},
  {id:'printer-k1-max', price:8990, category:'fdm', name:'Creality K1 Max', description:'طابعة خيوط بهيكل مغلق وتقنية CoreXY، بمساحة طباعة 300 × 300 × 300 مم.'},
  {id:'printer-professional-combo', price:9090, category:'fdm', name:'طابعة خيوط احترافية مغلقة', description:'طابعة مغلقة بتقنية خيوط متعددة ودقة مناسبة للمشاريع الاحترافية.'},
  {id:'printer-mars-5-ultra', price:4990, category:'resin', name:'ELEGOO Mars 5 Ultra 9K', description:'طابعة راتنج بتقنية MSLA ودقة شاشة 9K للمجسّمات الصغيرة ذات التفاصيل الدقيقة.'},
  {id:'printer-saturn-4-ultra', price:8499, category:'resin', name:'ELEGOO Saturn 4 Ultra 16K', description:'طابعة راتنج بشاشة 10 بوصات بدقة 16K، للمجسّمات الدقيقة والأعمال الأكبر حجماً.'}
].map(product => ({...product, images:['/'+product.id+'.webp'], videos:[]}));
