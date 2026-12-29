export type LocationLang = 'en' | 'mr' | 'hi';

const STATE_DEVANAGARI: Record<string, { mr: string; hi: string }> = {
  'andhra pradesh': { mr: 'आंध्र प्रदेश', hi: 'आंध्र प्रदेश' },
  'arunachal pradesh': { mr: 'अरुणाचल प्रदेश', hi: 'अरुणाचल प्रदेश' },
  'assam': { mr: 'आसाम', hi: 'असम' },
  'bihar': { mr: 'बिहार', hi: 'बिहार' },
  'chandigarh': { mr: 'चंदीगड', hi: 'चंडीगढ़' },
  'chhattisgarh': { mr: 'छत्तीसगड', hi: 'छत्तीसगढ़' },
  'dadra and nagar haveli and daman and diu': {
    mr: 'दादरा आणि नगर हवेली व दमण आणि दीव',
    hi: 'दादरा और नगर हवेली और दमन और दीव',
  },
  'delhi': { mr: 'दिल्ली', hi: 'दिल्ली' },
  'goa': { mr: 'गोवा', hi: 'गोवा' },
  'gujarat': { mr: 'गुजरात', hi: 'गुजरात' },
  'haryana': { mr: 'हरियाणा', hi: 'हरियाणा' },
  'himachal pradesh': { mr: 'हिमाचल प्रदेश', hi: 'हिमाचल प्रदेश' },
  'jammu and kashmir': { mr: 'जम्मू आणि काश्मीर', hi: 'जम्मू और कश्मीर' },
  'jharkhand': { mr: 'झारखंड', hi: 'झारखंड' },
  'karnataka': { mr: 'कर्नाटक', hi: 'कर्नाटक' },
  'kerala': { mr: 'केरळ', hi: 'केरल' },
  'ladakh': { mr: 'लडाख', hi: 'लद्दाख' },
  'lakshadweep': { mr: 'लक्षद्वीप', hi: 'लक्षद्वीप' },
  'madhya pradesh': { mr: 'मध्य प्रदेश', hi: 'मध्य प्रदेश' },
  'maharashtra': { mr: 'महाराष्ट्र', hi: 'महाराष्ट्र' },
  'manipur': { mr: 'मणिपूर', hi: 'मणिपुर' },
  'meghalaya': { mr: 'मेघालय', hi: 'मेघालय' },
  'mizoram': { mr: 'मिझोरम', hi: 'मिजोरम' },
  'nagaland': { mr: 'नागालँड', hi: 'नागालैंड' },
  'odisha': { mr: 'ओडिशा', hi: 'ओडिशा' },
  'puducherry': { mr: 'पुडुचेरी', hi: 'पुदुचेरी' },
  'punjab': { mr: 'पंजाब', hi: 'पंजाब' },
  'rajasthan': { mr: 'राजस्थान', hi: 'राजस्थान' },
  'sikkim': { mr: 'सिक्कीम', hi: 'सिक्किम' },
  'tamil nadu': { mr: 'तमिळनाडू', hi: 'तमिलनाडु' },
  'telangana': { mr: 'तेलंगणा', hi: 'तेलंगाना' },
  'tripura': { mr: 'त्रिपुरा', hi: 'त्रिपुरा' },
  'uttar pradesh': { mr: 'उत्तर प्रदेश', hi: 'उत्तर प्रदेश' },
  'uttarakhand': { mr: 'उत्तराखंड', hi: 'उत्तराखंड' },
  'west bengal': { mr: 'पश्चिम बंगाल', hi: 'पश्चिम बंगाल' },
  'andaman and nicobar islands': {
    mr: 'अंदमान आणि निकोबार बेटे',
    hi: 'अंडमान और निकोबार द्वीप समूह',
  },
};

const PLACE_DEVANAGARI: Record<string, { mr: string; hi: string }> = {
  // Maharashtra Districts & Key Talukas/Villages
  'ahmednagar': { mr: 'अहमदनगर', hi: 'अहमदनगर' },
  'ahilyanagar': { mr: 'अहिल्यानगर', hi: 'अहिल्यानगर' },
  'akola': { mr: 'अकोला', hi: 'अकोला' },
  'amravati': { mr: 'अमरावती', hi: 'अमरावती' },
  'aurangabad': { mr: 'औरंगाबाद', hi: 'औरंगाबाद' },
  'sambhajinagar': { mr: 'संभाजीनगर', hi: 'संभाजीनगर' },
  'chhatrapati sambhajinagar': { mr: 'छत्रपती संभाजीनगर', hi: 'छत्रपति संभाजीनगर' },
  'beed': { mr: 'बीड', hi: 'बीड' },
  'bhandara': { mr: 'भंडारा', hi: 'भंडारा' },
  'buldhana': { mr: 'बुलढाणा', hi: 'बुलढाणा' },
  'chandrapur': { mr: 'चंद्रपूर', hi: 'चंद्रपुर' },
  'dhule': { mr: 'धुळे', hi: 'धुले' },
  'gadchiroli': { mr: 'गडचिरोली', hi: 'गढ़चिरोली' },
  'gondia': { mr: 'गोंदिया', hi: 'गोंदिया' },
  'hingoli': { mr: 'हिंगोली', hi: 'हिंगोली' },
  'jalgaon': { mr: 'जळगाव', hi: 'जलगांव' },
  'jalna': { mr: 'जालना', hi: 'जालना' },
  'kolhapur': { mr: 'कोल्हापूर', hi: 'कोल्हापुर' },
  'latur': { mr: 'लातूर', hi: 'लातूर' },
  'mumbai city': { mr: 'मुंबई शहर', hi: 'मुंबई शहर' },
  'mumbai suburban': { mr: 'मुंबई उपनगर', hi: 'मुंबई उपनगर' },
  'nagpur': { mr: 'नागपूर', hi: 'नागपुर' },
  'nanded': { mr: 'नांदेड', hi: 'नांदेड़' },
  'nandurbar': { mr: 'नंदुरबार', hi: 'नंदुरबार' },
  'nashik': { mr: 'नाशिक', hi: 'नासिक' },
  'osmanabad': { mr: 'उस्मानाबाद', hi: 'उस्मानाबाद' },
  'dharashiv': { mr: 'धाराशिव', hi: 'धाराशिव' },
  'palghar': { mr: 'पालघर', hi: 'पालघर' },
  'parbhani': { mr: 'परभणी', hi: 'परभणी' },
  'pune': { mr: 'पुणे', hi: 'पुणे' },
  'raigad': { mr: 'रायगड', hi: 'रायगढ़' },
  'ratnagiri': { mr: 'रत्नागिरी', hi: 'रत्नागिरी' },
  'sangli': { mr: 'सांगली', hi: 'सांगली' },
  'satara': { mr: 'सातारा', hi: 'सतारा' },
  'sindhudurg': { mr: 'सिंधुदुर्ग', hi: 'सिंधुदुर्ग' },
  'solapur': { mr: 'सोलापूर', hi: 'सोलापुर' },
  'thane': { mr: 'ठाणे', hi: 'ठाणे' },
  'wardha': { mr: 'वर्धा', hi: 'वर्धा' },
  'washim': { mr: 'वाशिम', hi: 'वाशिम' },
  'yavatmal': { mr: 'यवतमाळ', hi: 'यवतमाल' },
  'gangapur': { mr: 'गंगापूर', hi: 'गंगापुर' },
  'lasur': { mr: 'लासूर', hi: 'लासूर' },
  'lasur station': { mr: 'लासूर स्टेशन', hi: 'लासूर स्टेशन' },
  'waluj': { mr: 'वाळूज', hi: 'वालूज' },
  'paithan': { mr: 'पैठण', hi: 'पैठण' },
  'vaijapur': { mr: 'वैजापूर', hi: 'वैजापुर' },
  'kannad': { mr: 'कन्नड', hi: 'कन्नड़' },
  'sillod': { mr: 'सिल्लोड', hi: 'सिल्लोड' },
  'phulambri': { mr: 'फुलंब्री', hi: 'फुलंब्री' },
  'khuldabad': { mr: 'खुलताबाद', hi: 'खुलताबाद' },
  'soygaon': { mr: 'सोयगाव', hi: 'सोयगांव' },
  'chikalthana': { mr: 'चिकलठाणा', hi: 'चिकलठाणा' },
  'shirdi': { mr: 'शिर्डी', hi: 'शिर्डी' },
  'pimpalwadi': { mr: 'पिंपळवाडी', hi: 'पिंपलवाड़ी' },
  'khandala': { mr: 'खंडाळा', hi: 'खंडाला' },
  'mukhed': { mr: 'मुखेड', hi: 'मुखेड़' },
  'baramati': { mr: 'बारामती', hi: 'बारामती' },
  'varanasi': { mr: 'वाराणसी', hi: 'वाराणसी' },
  'lucknow': { mr: 'लखनौ', hi: 'लखनऊ' },
  'gorakhpur': { mr: 'गोरखपूर', hi: 'गोरखपुर' },
  'prayagraj': { mr: 'प्रयागराज', hi: 'प्रयागराज' },
  'bengaluru': { mr: 'बेंगळुरू', hi: 'बेंगलुरु' },
  'hyderabad': { mr: 'हैदराबाद', hi: 'हैदराबाद' },
  'chennai': { mr: 'चेन्नई', hi: 'चेन्नई' },
  'kolkata': { mr: 'कोलकाता', hi: 'कोलकाता' },
};

const CONSONANTS: Array<[string, string]> = [
  ['ksh', 'क्ष'], ['dny', 'ज्ञ'], ['gny', 'ज्ञ'], ['shr', 'श्र'],
  ['kh', 'ख'], ['gh', 'घ'], ['chh', 'छ'], ['ch', 'च'], ['jh', 'झ'],
  ['th', 'थ'], ['dh', 'ध'], ['ph', 'फ'], ['bh', 'भ'], ['sh', 'श'],
  ['k', 'क'], ['g', 'ग'], ['j', 'ज'], ['t', 'त'], ['d', 'द'],
  ['n', 'न'], ['p', 'प'], ['f', 'फ'], ['b', 'ब'], ['m', 'म'],
  ['y', 'य'], ['r', 'र'], ['l', 'ल'], ['v', 'व'], ['w', 'व'],
  ['s', 'स'], ['h', 'ह'], ['z', 'झ'], ['q', 'क'], ['c', 'क'], ['x', 'क्स'],
];

const VOWELS_INIT: Array<[string, string]> = [
  ['aa', 'आ'], ['ee', 'ई'], ['oo', 'ऊ'], ['ai', 'ऐ'], ['au', 'औ'],
  ['a', 'अ'], ['i', 'इ'], ['u', 'उ'], ['e', 'ए'], ['o', 'ओ'],
];

const MATRAS: Array<[string, string]> = [
  ['aa', 'ा'], ['ee', 'ी'], ['oo', 'ू'], ['ai', 'ै'], ['au', 'ौ'],
  ['a', ''], ['i', 'ि'], ['u', 'ु'], ['e', 'े'], ['o', 'ो'],
];

function transliterateWordToDevanagari(word: string): string {
  if (/[\u0900-\u097F]/.test(word)) return word;
  const s = word.toLowerCase();
  if (!/^[a-z]+$/.test(s)) return word;

  let out = '';
  let i = 0;
  while (i < s.length) {
    // Handle initial or post-vowel vowels
    if (i === 0) {
      const vMatch = VOWELS_INIT.find(([pat]) => s.startsWith(pat, i));
      if (vMatch) {
        out += vMatch[1];
        i += vMatch[0].length;
        continue;
      }
    }

    const cMatch = CONSONANTS.find(([pat]) => s.startsWith(pat, i));
    if (cMatch) {
      out += cMatch[1];
      i += cMatch[0].length;
      if (i < s.length) {
        const mMatch = MATRAS.find(([pat]) => s.startsWith(pat, i));
        if (mMatch) {
          out += mMatch[1];
          i += mMatch[0].length;
        } else if (s[i] === 'n' && i + 1 < s.length && !'aeiou'.includes(s[i + 1])) {
          out += 'ं';
          i += 1;
        } else if (i < s.length) {
          out += '्';
        }
      }
      continue;
    }

    const vMid = VOWELS_INIT.find(([pat]) => s.startsWith(pat, i));
    if (vMid) {
      out += vMid[1];
      i += vMid[0].length;
      continue;
    }

    out += s[i];
    i += 1;
  }
  return out || word;
}

export function localizeLocationName(name: string, lang: LocationLang): string {
  if (!name || lang === 'en') return name;
  const key = name.trim().toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ');
  const stateHit = STATE_DEVANAGARI[key];
  if (stateHit) return stateHit[lang];
  const placeHit = PLACE_DEVANAGARI[key];
  if (placeHit) return placeHit[lang];

  return name
    .replace(/_/g, ' ')
    .split(/(\s+|-)/)
    .map((part) => (/^[a-zA-Z]+$/.test(part) ? transliterateWordToDevanagari(part) : part))
    .join('');
}
