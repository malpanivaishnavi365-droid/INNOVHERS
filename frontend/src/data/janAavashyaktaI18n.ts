export type SupportedFormLang = 'mr' | 'hi' | 'en';

export interface JanAavashyaktaFormStrings {
  formHeading: string;
  successTitle: string;
  referenceIdLabel: string;
  trackingTokenLabel: string;
  titleLabel: string;
  titlePlaceholder: string;
  categoryLabel: string;
  categoryNote: string;
  stateLabel: string;
  selectStatePlaceholder: string;
  districtLabel: string;
  selectDistrictPlaceholder: string;
  blockLabel: string;
  selectBlockPlaceholder: string;
  gramPanchayatLabel: string;
  villageLabel: string;
  selectVillagePlaceholder: string;
  otherManualOption: string;
  backToDropdown: string;
  descriptionLabel: string;
  descriptionPlaceholder: string;
  reasonLabel: string;
  reasonPlaceholder: string;
  peopleAffectedLabel: string;
  latitudeLabel: string;
  longitudeLabel: string;
  nameLabel: string;
  contactLabel: string;
  consentText: string;
  submitBtn: string;
  submittingBtn: string;
  categories: Record<string, string>;
}

export const JAN_AAVASHYAKTA_FORM_I18N: Record<SupportedFormLang, JanAavashyaktaFormStrings> = {
  en: {
    formHeading: 'Submit a Public Development Request',
    successTitle: 'Request Submitted Successfully',
    referenceIdLabel: 'Reference ID:',
    trackingTokenLabel: 'Private Tracking Token (save this securely):',
    titleLabel: 'Request Title *',
    titlePlaceholder: 'e.g., Drinking water solar overhead tank for Rampur ward',
    categoryLabel: 'Development Category *',
    categoryNote: 'Selecting a category does not automatically establish MPLADS eligibility.',
    stateLabel: 'State *',
    selectStatePlaceholder: '-- Select State --',
    districtLabel: 'District *',
    selectDistrictPlaceholder: '-- Select District --',
    blockLabel: 'Block / Taluka',
    selectBlockPlaceholder: '-- Select Block / Taluka --',
    gramPanchayatLabel: 'Gram Panchayat',
    villageLabel: 'Village / Locality *',
    selectVillagePlaceholder: '-- Select Village / Locality --',
    otherManualOption: 'Other (Enter manually)',
    backToDropdown: 'Choose from list',
    descriptionLabel: 'Detailed Description of Public Need *',
    descriptionPlaceholder: 'Describe the public issue or infrastructure requirement in detail...',
    reasonLabel: 'Reason Why Development Is Needed *',
    reasonPlaceholder: 'Explain how this work benefits citizens and why it is needed...',
    peopleAffectedLabel: 'Approx. People Affected (Optional — Citizen-Reported)',
    latitudeLabel: 'Latitude (Optional)',
    longitudeLabel: 'Longitude (Optional)',
    nameLabel: 'Your Name (Optional — Kept Strictly Private)',
    contactLabel: 'Contact Phone/Email (Optional — Never Published)',
    consentText:
      'I consent to public display of the anonymized project need (title, village/district, description) after moderation. My private contact details will never be published, and I understand this submission is a request for consideration, not an official MPLADS sanction.',
    submitBtn: 'Submit Development Request',
    submittingBtn: 'Submitting...',
    categories: {
      EDUCATION: 'Education (Schools / Libraries)',
      HEALTH: 'Public Health & Family Welfare',
      DRINKING_WATER: 'Drinking Water & Sanitation',
      ROADS: 'Railways, Roads, Bridges & Pathways',
      COMMUNITY_BUILDINGS: 'Public / Community Buildings',
      COMMUNITY_INFRASTRUCTURE: 'Public Conveniences, Safety & Security',
      AGRICULTURE_WATER: 'Irrigation, Drainage & Flood Control',
      ENERGY: 'Energy Supply & Distribution',
      ENVIRONMENT: 'Environment, Forests & Natural Resources',
      SPORTS_RECREATION: 'Public Recreational Facilities, Sports & Parks',
      OTHER: 'Other Potentially Eligible Public Infrastructure',
    },
  },
  mr: {
    formHeading: 'सार्वजनिक विकास मागणी नोंदवा',
    successTitle: 'मागणी यशस्वीरित्या नोंदवली गेली',
    referenceIdLabel: 'संदर्भ क्रमांक:',
    trackingTokenLabel: 'खाजगी ट्रॅकिंग टोकन (सुरक्षित जतन करा):',
    titleLabel: 'मागणीचे शीर्षक *',
    titlePlaceholder: 'उदा., लासूर गावासाठी पिण्याच्या पाण्याची सोलर टाकी',
    categoryLabel: 'विकास श्रेणी *',
    categoryNote: 'श्रेणी निवडल्याने MPLADS पात्रता आपोआप निश्चित होत नाही.',
    stateLabel: 'राज्य *',
    selectStatePlaceholder: '-- राज्य निवडा --',
    districtLabel: 'जिल्हा *',
    selectDistrictPlaceholder: '-- जिल्हा निवडा --',
    blockLabel: 'तालुका / गट',
    selectBlockPlaceholder: '-- तालुका निवडा --',
    gramPanchayatLabel: 'ग्रामपंचायत',
    villageLabel: 'गाव / परिसर *',
    selectVillagePlaceholder: '-- गाव निवडा --',
    otherManualOption: 'इतर (स्वतः लिहा)',
    backToDropdown: 'यादीतून निवडा',
    descriptionLabel: 'सार्वजनिक गरजेचे सविस्तर वर्णन *',
    descriptionPlaceholder: 'सार्वजनिक समस्या किंवा पायाभूत सुविधांची गरज सविस्तर लिहा...',
    reasonLabel: 'विकास कामाची आवश्यकता का आहे *',
    reasonPlaceholder: 'या कामामुळे नागरिकांना कसा फायदा होईल ते स्पष्ट करा...',
    peopleAffectedLabel: 'अंदाजे बाधित नागरिक (ऐच्छिक)',
    latitudeLabel: 'अक्षांश / Latitude (ऐच्छिक)',
    longitudeLabel: 'रेखांश / Longitude (ऐच्छिक)',
    nameLabel: 'तुमचे नाव (ऐच्छिक — पूर्णपणे गोपनीय)',
    contactLabel: 'संपर्क मोबाईल / ईमेल (ऐच्छिक — प्रसिद्ध केले जाणार नाही)',
    consentText:
      'मी तपासणीनंतर निनावी प्रकल्प गरज (शीर्षक, गाव/जिल्हा, वर्णन) सार्वजनिकरित्या दाखवण्यास संमती देतो/देते. माझे वैयक्तिक संपर्क तपशील कधीही प्रसिद्ध केले जाणार नाहीत आणि ही विनंती विचारासाठी आहे, अधिकृत MPLADS मंजुरी नाही हे मला मान्य आहे.',
    submitBtn: 'विकास मागणी सबमिट करा',
    submittingBtn: 'सबमिट करत आहे...',
    categories: {
      EDUCATION: 'शिक्षण (शाळा / ग्रंथालये)',
      HEALTH: 'सार्वजनिक आरोग्य व कुटुंब कल्याण',
      DRINKING_WATER: 'पिण्याचे पाणी व स्वच्छता',
      ROADS: 'रस्ते, पूल व पादचारी मार्ग',
      COMMUNITY_BUILDINGS: 'सार्वजनिक / समाज मंदिरे व इमारती',
      COMMUNITY_INFRASTRUCTURE: 'सार्वजनिक सुविधा, सुरक्षा व दिवाबत्ती',
      AGRICULTURE_WATER: 'सिंचन, निचरा व पूर नियंत्रण',
      ENERGY: 'वीज पुरवठा व वितरण',
      ENVIRONMENT: 'पर्यावरण, वने व नैसर्गिक संसाधने',
      SPORTS_RECREATION: 'क्रीडांगणे, उद्याने व मनोरंजन सुविधा',
      OTHER: 'इतर पात्र सार्वजनिक पायाभूत सुविधा',
    },
  },
  hi: {
    formHeading: 'सार्वजनिक विकास अनुरोध दर्ज करें',
    successTitle: 'अनुरोध सफलतापूर्वक दर्ज हो गया',
    referenceIdLabel: 'संदर्भ संख्या:',
    trackingTokenLabel: 'निजी ट्रैकिंग टोकन (सुरक्षित रखें):',
    titleLabel: 'अनुरोध का शीर्षक *',
    titlePlaceholder: 'उदा., पिंपलवाडी गाँव के लिए पेयजल सौर टंकी',
    categoryLabel: 'विकास श्रेणी *',
    categoryNote: 'श्रेणी चुनने से MPLADS पात्रता स्वतः तय नहीं होती।',
    stateLabel: 'राज्य *',
    selectStatePlaceholder: '-- राज्य चुनें --',
    districtLabel: 'जिला *',
    selectDistrictPlaceholder: '-- जिला चुनें --',
    blockLabel: 'ब्लॉक / तहसील / तालुका',
    selectBlockPlaceholder: '-- ब्लॉक / तहसील चुनें --',
    gramPanchayatLabel: 'ग्राम पंचायत',
    villageLabel: 'गाँव / मोहल्ला *',
    selectVillagePlaceholder: '-- गाँव चुनें --',
    otherManualOption: 'अन्य (स्वयं लिखें)',
    backToDropdown: 'सूची से चुनें',
    descriptionLabel: 'सार्वजनिक आवश्यकता का विस्तृत विवरण *',
    descriptionPlaceholder: 'सार्वजनिक समस्या या बुनियादी ढांचे की आवश्यकता का विस्तार से वर्णन करें...',
    reasonLabel: 'विकास कार्य की आवश्यकता क्यों है *',
    reasonPlaceholder: 'बताएं कि इस कार्य से नागरिकों को क्या लाभ होगा...',
    peopleAffectedLabel: 'अनुमानित प्रभावित नागरिक (वैकल्पिक)',
    latitudeLabel: 'अक्षांश / Latitude (वैकल्पिक)',
    longitudeLabel: 'देशांतर / Longitude (वैकल्पिक)',
    nameLabel: 'आपका नाम (वैकल्पिक — पूर्णतः गोपनीय)',
    contactLabel: 'संपर्क फ़ोन / ईमेल (वैकल्पिक — कभी प्रकाशित नहीं होगा)',
    consentText:
      'मैं समीक्षा के बाद गुमनाम परियोजना आवश्यकता (शीर्षक, गाँव/जिल्हा, विवरण) को सार्वजनिक रूप से प्रदर्शित करने की सहमति देता/देती हूँ। मेरा निजी संपर्क विवरण कभी प्रकाशित नहीं किया जाएगा, और मैं समझता/समझती हूँ कि यह केवल विचारार्थ अनुरोध है, आधिकारिक MPLADS स्वीकृति नहीं।',
    submitBtn: 'विकास अनुरोध सबमिट करें',
    submittingBtn: 'सबमिट हो रहा है...',
    categories: {
      EDUCATION: 'शिक्षा (विद्यालय / पुस्तकालय)',
      HEALTH: 'सार्वजनिक स्वास्थ्य एवं परिवार कल्याण',
      DRINKING_WATER: 'पेयजल एवं स्वच्छता',
      ROADS: 'सड़कें, पुल एवं मार्ग',
      COMMUNITY_BUILDINGS: 'सामुदायिक / सार्वजनिक भवन',
      COMMUNITY_INFRASTRUCTURE: 'सार्वजनिक सुविधाएं एवं सुरक्षा',
      AGRICULTURE_WATER: 'सिंचाई, जल निकासी एवं बाढ़ नियंत्रण',
      ENERGY: 'विद्युत आपूर्ति एवं वितरण',
      ENVIRONMENT: 'पर्यावरण, वन एवं प्राकृतिक संसाधन',
      SPORTS_RECREATION: 'खेल मैदान एवं सार्वजनिक उद्यान',
      OTHER: 'अन्य पात्र सार्वजनिक बुनियादी ढांचा',
    },
  },
};
