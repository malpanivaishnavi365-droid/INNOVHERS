export interface AdminLocationEntry {
  state: string;
  district: string;
  blockTehsil: string;
  villageTown: string;
}

/**
 * Compact India Administrative Hierarchy: State -> District -> Block/Taluka -> Villages.
 * Covers all 28 States and 8 Union Territories, all 36 Maharashtra districts + talukas,
 * and key districts/blocks across India. Merged dynamically with /api/v1/public/locations/master.
 */
const INDIA_ADMIN_TREE: Record<string, Record<string, Record<string, string[]>>> = {
  'Andhra Pradesh': {
    'Alluri Sitharama Raju': { Paderu: ['Paderu'] },
    Anakapalli: { Anakapalli: ['Anakapalli'] },
    Ananthapuramu: { Anantapur: ['Anantapur'] },
    Bapatla: { Bapatla: ['Bapatla'] },
    Chittoor: { Chittoor: ['Chittoor'] },
    'Dr. B.R. Ambedkar Konaseema': { Amalapuram: ['Amalapuram'] },
    'East Godavari': { Rajahmundry: ['Rajahmundry'] },
    Eluru: { Eluru: ['Eluru'] },
    Guntur: { Guntur: ['Guntur'] },
    Kakinada: { Kakinada: ['Kakinada'] },
    Krishna: { Machilipatnam: ['Machilipatnam'] },
    Kurnool: { Kurnool: ['Kurnool'] },
    NTR: { Vijayawada: ['Vijayawada'] },
    Nellore: { Nellore: ['Nellore'] },
    Prakasam: { Ongole: ['Ongole'] },
    Srikakulam: { Srikakulam: ['Srikakulam'] },
    Tirupati: { Tirupati: ['Tirupati'] },
    Visakhapatnam: { Visakhapatnam: ['Visakhapatnam'] },
    Vizianagaram: { Vizianagaram: ['Vizianagaram'] },
    'West Godavari': { Bhimavaram: ['Bhimavaram'] },
    'YSR Kadapa': { Kadapa: ['Kadapa'] },
  },
  'Arunachal Pradesh': {
    Changlang: { Changlang: ['Changlang'] },
    'East Siang': { Pasighat: ['Pasighat'] },
    'Itanagar Capital Complex': { Itanagar: ['Itanagar'] },
    'Lower Subansiri': { Ziro: ['Ziro'] },
    Papum_Pare: { Yupia: ['Yupia'] },
    Tawang: { Tawang: ['Tawang'] },
    'West Kameng': { Bomdila: ['Bomdila'] },
  },
  Assam: {
    Barpeta: { Barpeta: ['Barpeta'] },
    Cachar: { Silchar: ['Silchar'] },
    Dibrugarh: { Dibrugarh: ['Dibrugarh'] },
    Goalpara: { Goalpara: ['Goalpara'] },
    Jorhat: { Jorhat: ['Jorhat'] },
    Kamrup: { Amingaon: ['Amingaon'] },
    'Kamrup Metropolitan': { Guwahati: ['Guwahati'] },
    Nagaon: { Nagaon: ['Nagaon'] },
    Sivasagar: { Sivasagar: ['Sivasagar'] },
    Sonitpur: { Tezpur: ['Tezpur'] },
    Tinsukia: { Tinsukia: ['Tinsukia'] },
  },
  Bihar: {
    Araria: { Araria: ['Araria'] },
    Aurangabad: { Aurangabad: ['Aurangabad'] },
    Begusarai: { Begusarai: ['Begusarai'] },
    Bhagalpur: { Bhagalpur: ['Bhagalpur'] },
    Bhojpur: { Arrah: ['Arrah'] },
    Darbhanga: { Darbhanga: ['Darbhanga'] },
    Gaya: { Gaya: ['Gaya'] },
    Gopalganj: { Gopalganj: ['Gopalganj'] },
    Katihar: { Katihar: ['Katihar'] },
    Madhubani: { Madhubani: ['Madhubani'] },
    Munger: { Munger: ['Munger'] },
    Muzaffarpur: { Muzaffarpur: ['Muzaffarpur'] },
    Nalanda: { Biharsharif: ['Biharsharif'] },
    Patna: { Patna: ['Patna'], Danapur: ['Danapur'] },
    Purnia: { Purnia: ['Purnia'] },
    Rohtas: { Sasaram: ['Sasaram'] },
    Saharsa: { Saharsa: ['Saharsa'] },
    Samastipur: { Samastipur: ['Samastipur'] },
    Saran: { Chhapra: ['Chhapra'] },
    Siwan: { Siwan: ['Siwan'] },
    Vaishali: { Hajipur: ['Hajipur'] },
  },
  Chhattisgarh: {
    Balod: { Balod: ['Balod'] },
    Bastar: { Jagdalpur: ['Jagdalpur'] },
    Bilaspur: { Bilaspur: ['Bilaspur'] },
    Dantewada: { Dantewada: ['Dantewada'] },
    Dhamtari: { Dhamtari: ['Dhamtari'] },
    Durg: { Durg: ['Durg'] },
    Korba: { Korba: ['Korba'] },
    Raigarh: { Raigarh: ['Raigarh'] },
    Raipur: { Raipur: ['Raipur'] },
    Rajnandgaon: { Rajnandgaon: ['Rajnandgaon'] },
    Surguja: { Ambikapur: ['Ambikapur'] },
  },
  Goa: {
    'North Goa': { Bardez: ['Mapusa'], Tiswadi: ['Panaji'], Pernem: ['Pernem'] },
    'South Goa': { Salcete: ['Margao'], Mormugao: ['Vasco da Gama'], Ponda: ['Ponda'] },
  },
  Gujarat: {
    Ahmedabad: { Daskroi: ['Ahmedabad'], Sanand: ['Sanand'] },
    Amreli: { Amreli: ['Amreli'] },
    Anand: { Anand: ['Anand'] },
    Banaskantha: { Palanpur: ['Palanpur'] },
    Bharuch: { Bharuch: ['Bharuch'] },
    Bhavnagar: { Bhavnagar: ['Bhavnagar'] },
    Gandhinagar: { Gandhinagar: ['Gandhinagar'] },
    Jamnagar: { Jamnagar: ['Jamnagar'] },
    Junagadh: { Junagadh: ['Junagadh'] },
    Kachchh: { Bhuj: ['Bhuj'] },
    Kheda: { Nadiad: ['Nadiad'] },
    Mehsana: { Mehsana: ['Mehsana'] },
    Navsari: { Navsari: ['Navsari'] },
    Rajkot: { Rajkot: ['Rajkot'] },
    Surat: { Chorasi: ['Surat'], Bardoli: ['Bardoli'] },
    Vadodara: { Vadodara: ['Vadodara'] },
    Valsad: { Valsad: ['Valsad'] },
  },
  Haryana: {
    Ambala: { Ambala: ['Ambala'] },
    Bhiwani: { Bhiwani: ['Bhiwani'] },
    Faridabad: { Faridabad: ['Faridabad'] },
    Gurugram: { Gurugram: ['Gurugram'], Sohna: ['Sohna'] },
    Hisar: { Hisar: ['Hisar'] },
    Jhajjar: { Jhajjar: ['Jhajjar'] },
    Karnal: { Karnal: ['Karnal'] },
    Kurukshetra: { Thanesar: ['Kurukshetra'] },
    Panipat: { Panipat: ['Panipat'] },
    Rewari: { Rewari: ['Rewari'] },
    Rohtak: { Rohtak: ['Rohtak'] },
    Sonipat: { Sonipat: ['Sonipat'] },
    Yamunanagar: { Jagadhri: ['Yamunanagar'] },
  },
  'Himachal Pradesh': {
    Bilaspur: { Bilaspur: ['Bilaspur'] },
    Chamba: { Chamba: ['Chamba'] },
    Hamirpur: { Hamirpur: ['Hamirpur'] },
    Kangra: { Dharamshala: ['Dharamshala'], Palampur: ['Palampur'] },
    Kullu: { Kullu: ['Kullu'], Manali: ['Manali'] },
    Mandi: { Mandi: ['Mandi'] },
    Shimla: { Shimla: ['Shimla'] },
    Sirmaur: { Nahan: ['Nahan'] },
    Solan: { Solan: ['Solan'] },
    Una: { Una: ['Una'] },
  },
  Jharkhand: {
    Bokaro: { Chas: ['Bokaro'] },
    Deoghar: { Deoghar: ['Deoghar'] },
    Dhanbad: { Dhanbad: ['Dhanbad'] },
    'East Singhbhum': { Jamshedpur: ['Jamshedpur'] },
    Giridih: { Giridih: ['Giridih'] },
    Hazaribagh: { Hazaribagh: ['Hazaribagh'] },
    Palamu: { Medininagar: ['Medininagar'] },
    Ranchi: { Ranchi: ['Ranchi'] },
  },
  Karnataka: {
    Bagalkot: { Bagalkot: ['Bagalkot'] },
    Ballari: { Ballari: ['Ballari'] },
    Belagavi: { Belagavi: ['Belagavi'], Gokak: ['Gokak'] },
    'Bengaluru Rural': { Devanahalli: ['Devanahalli'] },
    'Bengaluru Urban': { Bengaluru: ['Bengaluru'] },
    Bidar: { Bidar: ['Bidar'] },
    Dakshina_Kannada: { Mangaluru: ['Mangaluru'] },
    Davanagere: { Davanagere: ['Davanagere'] },
    Dharwad: { Hubballi: ['Hubballi'], Dharwad: ['Dharwad'] },
    Kalaburagi: { Kalaburagi: ['Kalaburagi'] },
    Mandya: { Mandya: ['Mandya'] },
    Mysuru: { Mysuru: ['Mysuru'] },
    Shivamogga: { Shivamogga: ['Shivamogga'] },
    Tumakuru: { Tumakuru: ['Tumakuru'] },
    Udupi: { Udupi: ['Udupi'] },
    Vijayapura: { Vijayapura: ['Vijayapura'] },
  },
  Kerala: {
    Alappuzha: { Ambalapuzha: ['Alappuzha'] },
    Ernakulam: { Kanayannur: ['Kochi'], Aluva: ['Aluva'] },
    Idukki: { Thodupuzha: ['Thodupuzha'] },
    Kannur: { Kannur: ['Kannur'] },
    Kasaragod: { Kasaragod: ['Kasaragod'] },
    Kollam: { Kollam: ['Kollam'] },
    Kottayam: { Kottayam: ['Kottayam'] },
    Kozhikode: { Kozhikode: ['Kozhikode'] },
    Malappuram: { Eranad: ['Malappuram'] },
    Palakkad: { Palakkad: ['Palakkad'] },
    Pathanamthitta: { Kozhencherry: ['Pathanamthitta'] },
    Thiruvananthapuram: { Thiruvananthapuram: ['Thiruvananthapuram'] },
    Thrissur: { Thrissur: ['Thrissur'] },
    Wayanad: { Vythiri: ['Kalpetta'] },
  },
  'Madhya Pradesh': {
    Bhopal: { Huzur: ['Bhopal'] },
    Chhindwara: { Chhindwara: ['Chhindwara'] },
    Dewas: { Dewas: ['Dewas'] },
    Gwalior: { Gwalior: ['Gwalior'] },
    Indore: { Indore: ['Indore'], Mhow: ['Mhow'] },
    Jabalpur: { Jabalpur: ['Jabalpur'] },
    Khandwa: { Khandwa: ['Khandwa'] },
    Ratlam: { Ratlam: ['Ratlam'] },
    Rewa: { Rewa: ['Rewa'] },
    Sagar: { Sagar: ['Sagar'] },
    Satna: { Satna: ['Satna'] },
    Ujjain: { Ujjain: ['Ujjain'] },
  },
  Maharashtra: {
    Ahilyanagar: {
      Rahata: ['Shirdi', 'Pimpalwadi', 'Rahata', 'Loni'],
      Sangamner: ['Sangamner', 'Ghargaon'],
      Kopargaon: ['Kopargaon'],
      Shrirampur: ['Shrirampur'],
      Rahuri: ['Rahuri'],
      Nevasa: ['Nevasa'],
      Akole: ['Akole'],
      Parner: ['Parner'],
      Nagar: ['Ahilyanagar'],
      Pathardi: ['Pathardi'],
      Shevgaon: ['Shevgaon'],
      Shrigonda: ['Shrigonda'],
      Karjat: ['Karjat'],
      Jamkhed: ['Jamkhed'],
    },
    Akola: { Akola: ['Akola'], Akot: ['Akot'], Balapur: ['Balapur'], Murtizapur: ['Murtizapur'], Telhara: ['Telhara'] },
    Amravati: { Amravati: ['Amravati'], Achalpur: ['Achalpur'], Morshi: ['Morshi'], Warud: ['Warud'], Daryapur: ['Daryapur'] },
    Beed: { Beed: ['Beed'], Georai: ['Georai'], Majalgaon: ['Majalgaon'], Parli: ['Parli'], Ambajogai: ['Ambajogai'] },
    Bhandara: { Bhandara: ['Bhandara'], Tumsar: ['Tumsar'], Sakoli: ['Sakoli'], Pauni: ['Pauni'] },
    Buldhana: { Buldhana: ['Buldhana'], Chikhli: ['Chikhli'], Khamgaon: ['Khamgaon'], Malkapur: ['Malkapur'], Shegaon: ['Shegaon'] },
    Chandrapur: { Chandrapur: ['Chandrapur'], Ballarpur: ['Ballarpur'], Warora: ['Warora'], Bhadravati: ['Bhadravati'] },
    Dharashiv: { Dharashiv: ['Dharashiv'], Tuljapur: ['Tuljapur'], Omerga: ['Omerga'], Kalamb: ['Kalamb'] },
    Dhule: { Dhule: ['Dhule'], Sakri: ['Sakri'], Shirpur: ['Shirpur'], Shindkheda: ['Shindkheda'] },
    Gadchiroli: { Gadchiroli: ['Gadchiroli'], Aheri: ['Aheri'], Armori: ['Armori'], Chamorshi: ['Chamorshi'] },
    Gondia: { Gondia: ['Gondia'], Tirora: ['Tirora'], Arjuni_Morgaon: ['Arjuni Morgaon'], Amgaon: ['Amgaon'] },
    Hingoli: { Hingoli: ['Hingoli'], Basmath: ['Basmath'], Kalamnuri: ['Kalamnuri'], Sengaon: ['Sengaon'] },
    Jalgaon: { Jalgaon: ['Jalgaon'], Bhusawal: ['Bhusawal'], Chalisgaon: ['Chalisgaon'], Pachora: ['Pachora'], Chopda: ['Chopda'] },
    Jalna: { Jalna: ['Jalna'], Ambad: ['Ambad'], Bhokardan: ['Bhokardan'], Partur: ['Partur'] },
    Kolhapur: { Karvir: ['Kolhapur', 'Karvir'], Hatkanangale: ['Ichalkaranji'], Shirol: ['Shirol'], Kagal: ['Kagal'], Panhala: ['Panhala'] },
    Latur: { Latur: ['Latur'], Ausa: ['Ausa'], Udgir: ['Udgir'], Nilanga: ['Nilanga'], Ahmadpur: ['Ahmadpur'] },
    'Mumbai City': { 'Mumbai City': ['Colaba', 'Byculla', 'Dadar', 'Worli'] },
    'Mumbai Suburban': { Andheri: ['Andheri', 'Bandra'], Borivali: ['Borivali', 'Kandivali'], Kurla: ['Kurla', 'Chembur'] },
    Nagpur: { Nagpur_Urban: ['Nagpur'], Kamptee: ['Kamptee'], Hingna: ['Hingna'], Katol: ['Katol'], Ramtek: ['Ramtek'], Umred: ['Umred'] },
    Nanded: { Nanded: ['Nanded'], Kinwat: ['Kinwat'], Hadgaon: ['Hadgaon'], Deglur: ['Deglur'], Mukhed: ['Mukhed'] },
    Nandurbar: { Nandurbar: ['Nandurbar'], Shahada: ['Shahada'], Taloda: ['Taloda'], Navapur: ['Navapur'] },
    Nashik: { Nashik: ['Nashik'], Igatpuri: ['Igatpuri'], Sinnar: ['Sinnar'], Niphad: ['Niphad'], Malegaon: ['Malegaon'], Dindori: ['Dindori'] },
    Palghar: { Palghar: ['Palghar'], Vasai: ['Vasai', 'Virar'], Dahanu: ['Dahanu'], Wada: ['Wada'] },
    Parbhani: { Parbhani: ['Parbhani'], Gangakhed: ['Gangakhed'], Jintur: ['Jintur'], Pathri: ['Pathri'], Sailu: ['Sailu'] },
    Pune: {
      Haveli: ['Wagholi', 'Haveli', 'Pune'],
      Baramati: ['Baramati'],
      Mulshi: ['Mulshi', 'Paud'],
      Maval: ['Khandala', 'Lonavala', 'Vadgaon Maval'],
      Junnar: ['Junnar'],
      Shirur: ['Shirur'],
      Khed: ['Rajgurunagar'],
      Indapur: ['Indapur'],
      Daund: ['Daund'],
    },
    Raigad: { Alibag: ['Alibag'], Panvel: ['Panvel'], Karjat: ['Karjat'], Pen: ['Pen'], Mahad: ['Mahad'] },
    Ratnagiri: { Ratnagiri: ['Ratnagiri'], Chiplun: ['Chiplun'], Dapoli: ['Dapoli'], Khed: ['Khed'] },
    Sambhajinagar: {
      Gangapur: ['Lasur', 'Gangapur', 'Waluj'],
      Paithan: ['Paithan', 'Bidkin'],
      Vaijapur: ['Vaijapur'],
      Kannad: ['Kannad'],
      Sillod: ['Sillod'],
      Khuldabad: ['Khuldabad'],
      Phulambri: ['Phulambri'],
      Soegaon: ['Soegaon'],
      Aurangabad: ['Sambhajinagar', 'Chikalthana'],
    },
    Sangli: { Miraj: ['Sangli', 'Miraj'], Walwa: ['Islampur'], Tasgaon: ['Tasgaon'], Vita: ['Vita'] },
    Satara: { Satara: ['Satara'], Wai: ['Wai', 'Dhom'], Karad: ['Karad'], Phaltan: ['Phaltan'], Mahabaleshwar: ['Mahabaleshwar'] },
    Sindhudurg: { Kudal: ['Kudal'], Sawantwadi: ['Sawantwadi'], Malvan: ['Malvan'], Kankavli: ['Kankavli'] },
    Solapur: { Solapur_North: ['Solapur'], Pandharpur: ['Pandharpur'], Barshi: ['Barshi'], Akkalkot: ['Akkalkot'], Malshiras: ['Malshiras'] },
    Thane: { Thane: ['Thane'], Bhiwandi: ['Bhiwandi'], Kalyan: ['Kalyan', 'Dombivli'], Ulhasnagar: ['Ulhasnagar'], Ambarnath: ['Ambarnath'] },
    Wardha: { Wardha: ['Wardha'], Hinganghat: ['Hinganghat'], Arvi: ['Arvi'], Deoli: ['Deoli'] },
    Washim: { Washim: ['Washim'], Karanja: ['Karanja'], Mangrulpir: ['Mangrulpir'], Risod: ['Risod'] },
    Yavatmal: { Yavatmal: ['Yavatmal'], Pusad: ['Pusad'], Wani: ['Wani'], Umarkhed: ['Umarkhed'], Digras: ['Digras'] },
  },
  Manipur: {
    Bishnupur: { Bishnupur: ['Bishnupur'] },
    Churachandpur: { Churachandpur: ['Churachandpur'] },
    'Imphal East': { Porompat: ['Imphal East'] },
    'Imphal West': { Lamphelpat: ['Imphal'] },
    Thoubal: { Thoubal: ['Thoubal'] },
  },
  Meghalaya: {
    'East Khasi Hills': { Mylliem: ['Shillong'] },
    'Ri-Bhoi': { Umling: ['Nongpoh'] },
    'West Garo Hills': { Rongram: ['Tura'] },
  },
  Mizoram: {
    Aizawl: { Tlangnuam: ['Aizawl'] },
    Champhai: { Champhai: ['Champhai'] },
    Lunglei: { Lunglei: ['Lunglei'] },
  },
  Nagaland: {
    Dimapur: { Dimapur: ['Dimapur'] },
    Kohima: { Kohima: ['Kohima'] },
    Mokokchung: { Ongpangkong: ['Mokokchung'] },
  },
  Odisha: {
    Balasore: { Balasore: ['Balasore'] },
    Cuttack: { Cuttack: ['Cuttack'] },
    Ganjam: { Chhatrapur: ['Berhampur'] },
    Khordha: { Bhubaneswar: ['Bhubaneswar'] },
    Mayurbhanj: { Baripada: ['Baripada'] },
    Puri: { Puri: ['Puri'] },
    Sambalpur: { Sambalpur: ['Sambalpur'] },
    Sundargarh: { Rourkela: ['Rourkela'] },
  },
  Punjab: {
    Amritsar: { Amritsar: ['Amritsar'] },
    Bathinda: { Bathinda: ['Bathinda'] },
    Jalandhar: { Jalandhar: ['Jalandhar'] },
    Ludhiana: { Ludhiana: ['Ludhiana'] },
    Mohali: { Mohali: ['SAS Nagar'] },
    Patiala: { Patiala: ['Patiala'] },
  },
  Rajasthan: {
    Ajmer: { Ajmer: ['Ajmer'] },
    Alwar: { Alwar: ['Alwar'] },
    Bikaner: { Bikaner: ['Bikaner'] },
    Jaipur: { Jaipur: ['Jaipur'], Amber: ['Amber'] },
    Jodhpur: { Jodhpur: ['Jodhpur'] },
    Kota: { Kota: ['Kota'] },
    Udaipur: { Girwa: ['Udaipur'] },
  },
  Sikkim: {
    Gangtok: { Gangtok: ['Gangtok'] },
    Namchi: { Namchi: ['Namchi'] },
  },
  'Tamil Nadu': {
    Chennai: { Egmore: ['Chennai'], Mylapore: ['Chennai'] },
    Coimbatore: { Coimbatore: ['Coimbatore'] },
    Erode: { Erode: ['Erode'] },
    Kancheepuram: { Kancheepuram: ['Kancheepuram'] },
    Madurai: { Madurai: ['Madurai'] },
    Salem: { Salem: ['Salem'] },
    Thanjavur: { Thanjavur: ['Thanjavur'] },
    Tiruchirappalli: { Tiruchirappalli: ['Tiruchirappalli'] },
    Tirunelveli: { Tirunelveli: ['Tirunelveli'] },
    Vellore: { Vellore: ['Vellore'] },
  },
  Telangana: {
    Adilabad: { Adilabad: ['Adilabad'] },
    Hyderabad: { Khairatabad: ['Hyderabad'] },
    Karimnagar: { Karimnagar: ['Karimnagar'] },
    Khammam: { Khammam: ['Khammam'] },
    Nizamabad: { Nizamabad: ['Nizamabad'] },
    Rangareddy: { Rajendranagar: ['Rajendranagar'] },
    Warangal: { Warangal: ['Warangal'] },
  },
  Tripura: {
    Gomati: { Udaipur: ['Udaipur'] },
    'West Tripura': { Sadar: ['Agartala'] },
  },
  'Uttar Pradesh': {
    Agra: { Agra: ['Agra'] },
    Aligarh: { Koil: ['Aligarh'] },
    Ayodhya: { Sohawal: ['Ayodhya'] },
    Bareilly: { Bareilly: ['Bareilly'] },
    'Gautam Buddha Nagar': { Dadri: ['Noida'], Jewar: ['Jewar'] },
    Ghaziabad: { Ghaziabad: ['Ghaziabad'] },
    Gorakhpur: {
      Pipraich: ['Pipraich', 'Rampur'],
      Sahjanwa: ['Sahjanwa'],
      Campierganj: ['Campierganj'],
    },
    Jhansi: { Jhansi: ['Jhansi'] },
    Kanpur_Nagar: { Kanpur: ['Kanpur'] },
    Lucknow: { Lucknow: ['Lucknow'], Mohanlalganj: ['Mohanlalganj'] },
    Mathura: { Mathura: ['Mathura'] },
    Meerut: { Meerut: ['Meerut'] },
    Prayagraj: { Phulpur: ['Prayagraj'], Soraon: ['Soraon'] },
    Varanasi: {
      Pindra: ['Baragaon', 'Pindra', 'Rampur'],
      Cholapur: ['Cholapur'],
      Harhua: ['Harhua'],
      'Kashi Vidyapeeth': ['Rohania'],
      Sewapuri: ['Sewapuri'],
    },
  },
  Uttarakhand: {
    Almora: { Almora: ['Almora'] },
    Dehradun: { Dehradun: ['Dehradun'], Rishikesh: ['Rishikesh'] },
    Haridwar: { Haridwar: ['Haridwar'], Roorkee: ['Roorkee'] },
    Nainital: { Haldwani: ['Haldwani'], Nainital: ['Nainital'] },
    'Udham Singh Nagar': { Rudrapur: ['Rudrapur'] },
  },
  'West Bengal': {
    Darjeeling: { Siliguri: ['Siliguri'], Darjeeling: ['Darjeeling'] },
    Hooghly: { Chinsurah: ['Chinsurah'] },
    Howrah: { Howrah: ['Howrah'] },
    Kolkata: { Kolkata: ['Kolkata'] },
    Murshidabad: { Berhampore: ['Berhampore'] },
    Nadia: { Krishnanagar: ['Krishnanagar'] },
    'North 24 Parganas': { Barasat: ['Barasat'] },
    'South 24 Parganas': { Alipore: ['Alipore'] },
  },
  // 8 Union Territories
  'Andaman and Nicobar Islands': {
    'South Andaman': { Port_Blair: ['Sri Vijaya Puram'] },
    Nicobar: { Car_Nicobar: ['Car Nicobar'] },
  },
  Chandigarh: {
    Chandigarh: { Chandigarh: ['Chandigarh'] },
  },
  'Dadra and Nagar Haveli and Daman and Diu': {
    'Dadra and Nagar Haveli': { Silvassa: ['Silvassa'] },
    Daman: { Daman: ['Daman'] },
    Diu: { Diu: ['Diu'] },
  },
  Delhi: {
    'Central Delhi': { Civil_Lines: ['Civil Lines'] },
    'New Delhi': { Chanakyapuri: ['New Delhi'] },
    'North Delhi': { Alipur: ['Alipur'] },
    'South Delhi': { Saket: ['Saket'] },
    'West Delhi': { Punjabi_Bagh: ['Punjabi Bagh'] },
  },
  'Jammu and Kashmir': {
    Anantnag: { Anantnag: ['Anantnag'] },
    Baramulla: { Baramulla: ['Baramulla'] },
    Jammu: { Jammu: ['Jammu'] },
    Srinagar: { Srinagar: ['Srinagar'] },
  },
  Ladakh: {
    Kargil: { Kargil: ['Kargil'] },
    Leh: { Leh: ['Leh'] },
  },
  Lakshadweep: {
    Lakshadweep: { Kavaratti: ['Kavaratti'] },
  },
  Puducherry: {
    Karaikal: { Karaikal: ['Karaikal'] },
    Puducherry: { Puducherry: ['Puducherry'] },
  },
};

export const BUILTIN_ADMIN_LOCATIONS: AdminLocationEntry[] = Object.entries(INDIA_ADMIN_TREE).flatMap(
  ([state, districts]) =>
    Object.entries(districts).flatMap(([district, blocks]) =>
      Object.entries(blocks).flatMap(([blockTehsil, villages]) =>
        villages.map((villageTown) => ({
          state,
          district: district.replace(/_/g, ' '),
          blockTehsil: blockTehsil.replace(/_/g, ' '),
          villageTown,
        }))
      )
    )
);

export function mergeAdminLocations(imported: AdminLocationEntry[]): AdminLocationEntry[] {
  const seen = new Set<string>();
  const merged: AdminLocationEntry[] = [];
  for (const row of [...imported, ...BUILTIN_ADMIN_LOCATIONS]) {
    const state = (row.state || '').trim();
    const district = (row.district || '').trim();
    const blockTehsil = (row.blockTehsil || '').trim();
    const villageTown = (row.villageTown || '').trim();
    if (!state || !district) continue;
    const key = `${state.toLowerCase()}|${district.toLowerCase()}|${blockTehsil.toLowerCase()}|${villageTown.toLowerCase()}`;
    if (!seen.has(key)) {
      seen.add(key);
      merged.push({ state, district, blockTehsil, villageTown });
    }
  }
  return merged;
}

const LOCATION_SYNONYMS: Record<string, string> = {
  'महाराष्ट्र': 'maharashtra',
  'उत्तर प्रदेश': 'uttar pradesh',
  'संभाजीनगर': 'sambhajinagar',
  'छत्रपती संभाजीनगर': 'sambhajinagar',
  'chhatrapati sambhajinagar': 'sambhajinagar',
  'sambhaji nagar': 'sambhajinagar',
  'aurangabad': 'sambhajinagar',
  'औरंगाबाद': 'sambhajinagar',
  'गंगापूर': 'gangapur',
  'गंगापुर': 'gangapur',
  'लासुर': 'lasur',
  'लासूर': 'lasur',
  'lasur station': 'lasur',
};

export function normalizeLocationKey(value: string): string {
  const norm = value.trim().toLowerCase().replace(/\s+/g, ' ');
  return LOCATION_SYNONYMS[norm] ?? norm;
}

export function getStates(locations: AdminLocationEntry[]): string[] {
  return Array.from(new Set(locations.map((l) => l.state).filter(Boolean))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export function getDistrictsForState(locations: AdminLocationEntry[], state: string): string[] {
  if (!state.trim()) return [];
  const norm = normalizeLocationKey(state);
  return Array.from(
    new Set(
      locations
        .filter((l) => normalizeLocationKey(l.state) === norm)
        .map((l) => l.district)
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}

export function getBlocksForDistrict(
  locations: AdminLocationEntry[],
  state: string,
  district: string
): string[] {
  if (!district.trim()) return [];
  const normD = normalizeLocationKey(district);
  const normS = normalizeLocationKey(state);
  return Array.from(
    new Set(
      locations
        .filter(
          (l) =>
            normalizeLocationKey(l.district) === normD &&
            (!normS || normalizeLocationKey(l.state) === normS)
        )
        .map((l) => l.blockTehsil)
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}

export function getVillagesForSelection(
  locations: AdminLocationEntry[],
  state: string,
  district: string,
  blockTehsil: string
): string[] {
  if (!district.trim()) return [];
  const normS = normalizeLocationKey(state);
  const normD = normalizeLocationKey(district);
  const normB = normalizeLocationKey(blockTehsil);
  return Array.from(
    new Set(
      locations
        .filter(
          (l) =>
            normalizeLocationKey(l.district) === normD &&
            (!normS || normalizeLocationKey(l.state) === normS) &&
            (!normB || normalizeLocationKey(l.blockTehsil) === normB)
        )
        .map((l) => l.villageTown)
        .filter(Boolean)
    )
  ).sort((a, b) => a.localeCompare(b));
}

export function getGramPanchayatsForSelection(
  locations: AdminLocationEntry[],
  state: string,
  district: string,
  blockTehsil: string
): string[] {
  if (!district.trim() || !blockTehsil.trim()) return [];
  return getVillagesForSelection(locations, state, district, blockTehsil);
}
