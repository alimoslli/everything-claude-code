/**
 * Corrections from checking every list by hand, by the question they belong to.
 * out: not right, so not an answer. name: the name people see. also: more ways to write it.
 * not: a name that belongs to something else. add: an answer that was missing (50 points).
 * wrong: looks like an answer and is not one. inside: "tv remote" is fine for "remote".
 */
const COUNTRIES = 'Afghanistan,Albania,Algeria,Andorra,Angola,Argentina,Armenia,Australia,Austria,Azerbaijan,Bahamas,Bahrain,Bangladesh,Barbados,Belarus,Belgium,Belize,Benin,Bhutan,Bolivia,Bosnia,Botswana,Brazil,Brunei,Bulgaria,Burkina Faso,Burundi,Cambodia,Cameroon,Canada,Chad,Chile,China,Colombia,Comoros,Congo,Costa Rica,Croatia,Cuba,Cyprus,Czech Republic,Denmark,Djibouti,Dominica,Dominican Republic,Ecuador,Egypt,El Salvador,Eritrea,Estonia,Eswatini,Ethiopia,Fiji,Finland,France,Gabon,Gambia,Georgia,Germany,Ghana,Greece,Grenada,Guatemala,Guinea,Guinea Bissau,Guyana,Haiti,Honduras,Hungary,Iceland,India,Indonesia,Iran,Iraq,Ireland,Israel,Italy,Ivory Coast,Jamaica,Japan,Jordan,Kazakhstan,Kenya,Kiribati,Kosovo,Kuwait,Kyrgyzstan,Laos,Latvia,Lebanon,Lesotho,Liberia,Libya,Liechtenstein,Lithuania,Luxembourg,Madagascar,Malawi,Malaysia,Maldives,Mali,Malta,Marshall Islands,Mauritania,Mauritius,Mexico,Micronesia,Moldova,Monaco,Mongolia,Montenegro,Morocco,Mozambique,Myanmar,Namibia,Nauru,Nepal,Netherlands,New Zealand,Nicaragua,Niger,Nigeria,North Korea,North Macedonia,Norway,Oman,Pakistan,Palau,Palestine,Panama,Papua New Guinea,Paraguay,Peru,Philippines,Poland,Portugal,Qatar,Romania,Russia,Rwanda,Samoa,San Marino,Saudi Arabia,Senegal,Serbia,Seychelles,Sierra Leone,Singapore,Slovakia,Slovenia,Solomon Islands,Somalia,South Africa,South Korea,South Sudan,Spain,Sri Lanka,Sudan,Suriname,Sweden,Switzerland,Syria,Taiwan,Tajikistan,Tanzania,Thailand,Togo,Tonga,Trinidad and Tobago,Tunisia,Turkey,Turkmenistan,Tuvalu,Uganda,Ukraine,UAE,United Kingdom,England,Scotland,Wales,USA,America,Uruguay,Uzbekistan,Vanuatu,Vatican,Venezuela,Vietnam,Yemen,Zambia,Zimbabwe,بولندا,غامبيا,غينيا,صربيا,أيسلندا,انجولا'.split(',');
const LANGUAGES = 'English,French,Spanish,Italian,German,Irish,Dutch,Portuguese,Polish,Turkish,Swedish,Norwegian,Danish,Finnish,Czech,Hungarian,Romanian,Croatian,Slovak,Vietnamese,Indonesian,Malay,Swahili,Latin,Welsh,Albanian,Icelandic'.split(',');
export const OUT = {
  8: ['North 90', 'South 90', 'Police Academy', 'AUC', 'Mohamed Naguib Axis'], 5: ['El Nasr Road'], 10: ['Carnelia'], 11: ['Tiran Island', 'Sanafir Island'], 13: ['National Bank club (El Bank El Ahly)'], 16: ['Baron Palace'],
  28: ['Taala Adalaak', 'Nawart Ayamy'], 29: ['Ard El Nefaq', 'Mamnou Fe Leilat El Dokhla'], 32: ['El Mohazzab'], 37: ['Barney'], 38: ['Alexandra Steele'], 56: ['Water', 'Tomato paste', 'Garlic powder', 'Chili oil'], 57: ['Boiled eggs'], 62: ['Otlob'],
  64: ['Prayer room'], 65: ['Omar Effendi', 'Sednaoui'], 66: ['Tobacco'], 70: ['Kesar'], 71: ['Tomato sauce'], 72: ['Pickl', 'Mori Sushi'], 76: ['Anguilla', 'Hong Kong', 'Macau', 'Bermuda', 'Isle of Man', 'Jersey', 'Guernsey', 'Virgin Islands', 'Turks and Caicos', 'Falkland Islands', 'Montserrat', 'Saint Helena'],
  81: ['Bird'], 82: ['Goose (Canada Goose)'], 83: ['Penis', 'Vagina', 'Anus'], 89: ['Paddle tennis', 'Stick fighting'], 92: ['Dark mode', 'App', 'Bot', 'Cursor'], 97: ['Viagra'], 99: ['Saw blade', 'Hair brush'], 101: ['Steering wheel', 'Needle'],
};
export const NAME = {
  13: { 'WE club (Telecom Egypt)': 'Telecom Egypt' }, 17: { 'Convertible mark': 'Mark' }, 31: { 'Metcaf El Sham3': 'Mathaf El Sham3' }, 34: { 'Nour El Sherif\'s wife Poussy': 'Poussy', 'Saba Mubarak\'s co-star Salma Abu Deif': 'Salma Abu Deif', 'Mahmoud\'s Abla: Sabreen': 'Sabreen', 'Donia El Sherbiny': 'Dina El Sherbiny' },
  41: { 'Aks Ma2': 'In Kont Asameh' }, 45: { 'Eslam Fantasy': 'Eslam Fanta', Hanagra: 'Hangara' }, 49: { 'Achraf Ounajem': 'Mohamed Ounajem' }, 66: { 'Medal / Keychain': 'Keychain' },
};
export const NOT = {
  6: { Tahrir: ['Ismailia Square (old name)'] }, 11: { Sataya: ['Dolphin House'] }, 13: { 'WE club (Telecom Egypt)': ['وي'] }, 16: { 'Temple of the Oracle (Siwa)': ['Amun temple'] }, 17: { 'Convertible mark': ['Deutsche mark'] }, 22: { 'Jebel Uweinat': ['شرق العوينات'] }, 27: { JBR: ['Jumeirah Beach'] },
  31: { 'Raya w Sekina': ['Ismail Yassin Yekabel Raya w Sekina'] }, 54: { Raya: ['David'] }, 57: { Vinegar: ["Da'a", 'دقة'] }, 69: { 'Sniffer dog': ['Police dog', 'كلب بوليسي'] }, 82: { 'Moose (Abercrombie)': ['أيل'] }, 87: { Bassoon: ['Fagot'] }, 93: { 'Vodafone Cash': [] },
};
export const ALSO = {
  2: { Sadat: [] }, 5: { '90 Street (El Teseen)': ['90th Street', 'Share3 El Teseen', 'Share3 90', 'شارع 90', 'Tes3een', 'El Tes3een'] }, 9: { '6 October': ['6th of October', '6 October City', 'مدينة 6 اكتوبر'] }, 12: { 'October 6 (O6U)': ['6 October', '6th of October University'] },
  11: { Sataya: ['Dolphin Reef'], 'Samadai Reef': ['Dolphin House'] }, 23: { 'Military Museum': ['War Museum'] }, 45: { Hanagra: ['Hanjara', '7angara'] }, 57: { Eggs: ['Boiled eggs', 'بيض مسلوق', 'Beid', 'Beid masloo2'] }, 62: { Talabat: ['Otlob', 'اطلب'] }, 69: { Gates: ['بوابة', 'Bawaba'] },
  78: { Denmark: ['الدانمرك'], 'Saudi Arabia': ['المملكة العربية السعودية', 'Saudi', 'KSA'] }, 82: { 'Deer (John Deere)': ['أيل'] }, 87: { Kawala: ['كولة'] }, 88: { Canoeing: ['Kayaking'] }, 89: { Tahtib: ['Stick fighting', 'قتال العصي'] },
  95: { GTA: ['GTA San Andreas', 'GTA Vice City', 'GTA 3', 'Grand Theft Auto San Andreas', 'Grand Theft Auto Vice City'], PES: ['PES 6', 'PES 5', 'PES 2006', 'PES 2007', 'PES 2008', 'Pro Evolution'], FIFA: ['FIFA 2005', 'FIFA 2006', 'FIFA 07', 'FIFA 08', 'FIFA 09', 'FIFA 10', 'FIFA Street'], 'Need for Speed': ['NFS Most Wanted', 'Need for Speed Most Wanted', 'NFS Underground', 'Need for Speed Underground', 'NFS Carbon'] },
};
export const ADD = {
  12: [["Suez University", "جامعة السويس"]],
  14: [["Ramses III", "Ramses 3", "رمسيس الثالث", "Ramses the third"], ["Ramses I", "Ramses 1", "رمسيس الأول"]],
  27: [["Jumeirah Beach", "شاطئ جميرا"]],
  31: [["Ismail Yassin Yekabel Raya w Sekina", "إسماعيل ياسين يقابل ريا وسكينة"]],
  34: [["Samiha Ayoub", "سميحة أيوب"], ["Madiha Yousri", "مديحة يسري"], ["Huda Sultan", "Hoda Sultan", "هدى سلطان"], ["Ruby", "روبي"], ["Nelly", "نيللي"], ["Hend Sabry", "هند صبري"]],
  43: [["Julia Boutros", "جوليا بطرس", "Julia Butros"]],
  44: [["Molotof", "مولوتوف"], ["Hamo El Tikha", "Hamo Tikha", "حمو الطيخا"]],
  47: [["Mohamed Soltan", "محمد سلطان"], ["Sary Hany", "ساري هاني"]],
  48: [["Ahmed Hassan", "أحمد حسن"], ["Gedo", "Mohamed Nagy Gedo", "جدو"], ["Emad El Nahhas", "عماد النحاس"], ["Salah Mohsen", "صلاح محسن"], ["Ahmed Abdelkader", "أحمد عبد القادر"]],
  49: [["Abdallah Gomaa", "عبد الله جمعة"], ["Ayman Younes", "أيمن يونس"], ["Tarek El Sayed", "طارق السيد"]],
  54: [["David Seaman", "Seaman", "سيمان"], ["Aaron Ramsdale", "Ramsdale", "رامسديل"], ["Gregor Kobel", "Kobel", "كوبيل"]],
  61: [["United Bank", "المصرف المتحد"], ["EBank", "Export Development Bank", "EBE Bank", "البنك المصري لتنمية الصادرات", "بنك تنمية الصادرات"], ["Arab International Bank", "AIB", "المصرف العربي الدولي"], ["Bank ABC", "بنك ABC"]],
  62: [["MoneyFellows", "Money Fellows", "ماني فيلوز"], ["Thndr", "Thunder", "ثاندر"], ["Blnk", "بلينك"], ["Raya", "Raya Shop", "راية"], ["2B", "تو بي"]],
  64: [["Cars", "Car", "3arabeyat", "عربيات", "عربية"]],
  67: [["Clothes", "Hodoom", "Hedoom", "هدوم"], ["Flash drive", "Flasha", "USB", "فلاشة"], ["Car cover", "Ghata el 3arabeya", "غطا العربية"], ["Bag", "Shanta", "شنطة"]],
  68: [["Tables", "Tarabezat", "ترابيزات", "طرابيزات"], ["Cigarettes", "Sagayer", "سجاير"]],
  69: [["Police", "بوليس", "شرطة", "ظباط", "Zobat", "Officers"], ["Airport staff", "Employees", "Staff", "Workers", "Mowazafeen", "موظفين"]],
  72: [["La Poire", "لابوار"], ["Simonds", "سيموندس"], ["El Omda", "العمدة"], ["Mori Sushi", "موري سوشي"]],
  85: [["Rhodium", "روديوم"], ["Thallium", "ثاليوم"], ["Cerium", "سيريوم"], ["Thulium", "ثوليوم"]],
  88: [["Ski jumping", "قفز بالزلاجات"], ["Hurdles", "حواجز", "قفز الحواجز"], ["Hammer throw", "رمي المطرقة", "رمي المطرقه"]],
  91: [["HTC"], ["Alcatel", "ألكاتيل"], ["Daewoo", "دايو"], ["JVC"], ["Pioneer", "بايونير"]],
  92: [["Copy", "كوبي"], ["Flash", "فلاش"], ["Galaxy", "جالكسي"], ["Orange", "أورانج"]],
  93: [["iPad", "آيباد", "Ipad"], ["Mall of Egypt", "مول مصر", "مول أوف إيجيبت"], ["Mall of Arabia", "مول العرب", "مول أوف أرابيا"], ["Elmenus", "المنيوز"], ["LRT", "Light rail", "القطار الكهربائي الخفيف"]],
  95: [["Crazy Taxi", "كريزي تاكسي"], ["Delta Force", "دلتا فورس"], ["Cars", "كارز"], ["The Getaway"]],
  96: [["Alcohol", "الكحول", "كحول"], ["Muslin", "موسلين"], ["Alfalfa"]],
  97: [["Pepsi", "بيبسي"], ["Fine", "فاين"], ["Raid", "ريد"]],
  98: [["Sus"]],
  99: [["Grater", "Cheese grater", "Mabshara", "مبشرة"]],
  101: [["Needle", "Ebra", "إبرة"]],
};
export const WRONG = {
  75: COUNTRIES, 76: COUNTRIES, 77: COUNTRIES, 78: COUNTRIES, 80: LANGUAGES, 1: ['Istanbul', 'Tehran', 'Ankara', 'Jeddah', 'Dubai', 'Alexandria', 'Casablanca'], 18: ['Rabat', 'Aqaba', 'Cairo', 'Paris', 'Madrid', 'Lisbon', 'Milan'],
  48: ['Ahmed Fatouh', 'Fatouh'], 49: ['Ahmed Fathy', 'Ahmed Fathi'], 56: ['Cheese', 'Gebna'], 71: ['Cheese', 'Gebna'], 93: ['Vodafone'],
};
/** Things around you and players people know by surname. */
export const INSIDE = new Set([54, 55, 56, 57, 58, 59, 60, 62, 64, 66, 67, 68, 69, 70, 71, 73, 74, 86, 90]);
