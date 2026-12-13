// Hindi voices pronounce Devanagari far better than Roman Hindi, so replies are converted before speaking.
// Names and words not in this list are handled in script.js.
const PAIRS = `boliye:बोलिए kiska:किसका visit:विज़िट tha:था ward:वार्ड wali:वाली ya:या sahi:सही hai:है haan:हाँ nahi:नहीं
mahine:महीने di:दी gayi:गई agla:अगला check-up:चेकअप ravivaar:रविवार somvaar:सोमवार mangalvaar:मंगलवार budhvaar:बुधवार
guruvaar:गुरुवार shukravaar:शुक्रवार shanivaar:शनिवार january:जनवरी february:फ़रवरी march:मार्च april:अप्रैल may:मई june:जून
july:जुलाई august:अगस्त september:सितंबर october:अक्टूबर november:नवंबर december:दिसंबर by:बाय bp:बीपी hb:एच बी
vajan:वज़न kilo:किलो goli:गोली teeka:टीका iron:आयरन calcium:कैल्शियम dhyan:ध्यान dijiye:दीजिए zyada:ज़्यादा aaj:आज hi:ही
anm:ए एन एम ko:को refer:रेफ़र karein:करें khoon:खून ki:की bahut:बहुत kami:कमी bachche:बच्चे ka:का kam:कम save:सेव ho:हो
gaya:गया is:इस aapke:आपके gaye:गए upar:ऊपर neeche:नीचे number:नंबर kya:क्या suna:सुना kya:क्या ye:ये dobara:दोबारा mahina:महीना
patient:मरीज़ naam:नाम list:लिस्ट mein:में mila:मिला naya:नया bana:बना doon:दूँ banaun:बनाऊँ awaaz:आवाज़ saaf:साफ़ aayi:आई
thoda:थोड़ा paas:पास se:से jaankari:जानकारी mili:मिली aur:और kiya:किया theek:ठीक referral:रेफ़रल likh:लिख diya:दिया koi:कोई
baaki:बाकी kal:कल aapko:आपको jaana:जाना follow-up:फ़ॉलोअप abhi:अभी hui:हुई kul:कुल khula:खुला pehle:पहले poora:पूरा
cancel:रद्द hata:हटा bola:बोला kis:किस lakshan:लक्षण beh:बह khansi:खाँसी daure:दौरे behoshi:बेहोशी saans:साँस dikkat:दिक्कत bukhar:बुखार chakkar:चक्कर ulti:उल्टी peela:पीला sir:सिर dard:दर्द pet:पेट dhundhla:धुंधला dikhna:दिखना chehre:चेहरे haath:हाथ par:पर sujan:सूजन paani:पानी nikalna:निकलना bachcha:बच्चा hil:हिल doodh:दूध pee:पी sharir:शरीर thanda:ठंडा sust:सुस्त delivery:डिलीवरी baad:बाद apni:अपनी aise:ऐसे poochiye:पूछिए kiske:किसके ghar:घर meri:मेरी dikhao:दिखाओ hafte:हफ्ते agle:अगले thi:थी report:रिपोर्ट taiyaar:तैयार khatre:खतरे dekhe:देखे maa:माँ alag:अलग ek:एक baat:बात rakhein:रखें rakhi:रखी date:तारीख chahiye:चाहिए wale:वाले khatra:खतरा kisi:किसी dikha:दिखा dekha:देखा ne:ने late:देर hain:हैं pregnant:गर्भवती baby:बेबी galat:गलत sirf:सिर्फ़ woh:वो anya:अन्य anc:ए एन सी tb:टी बी pnc:पी एन सी
immunisation:टीकाकरण newborn:नवजात jab:जब tayyar:तैयार hon:हों mic:माइक dabakar:दबाकर
bimari:बीमारी kamzori:कमज़ोरी pheeki:फीकी chamdi:चमड़ी kuch:कुछ message:मैसेज bhejiye:भेजिए likha:लिखा khujli:खुजली daane:दाने kamar:कमर badan:बदन seene:सीने peshab:पेशाब jalan:जलन
bhookh:भूख lagti:लगती ghatna:घटना raat:रात pasina:पसीना zukam:ज़ुकाम dast:दस्त kami:कमी malaria:मलेरिया dengue:डेंगू typhoid:टाइफ़ाइड
din:दिन hua:हुआ liya:लिया tarikh:तारीख dekhna:देखना dekh:देख hona:होना dawai:दवाई bleeding:ब्लीडिंग tablets:टैबलेट
shunya:शून्य ek:एक do:दो teen:तीन chaar:चार paanch:पाँच chhe:छह saat:सात aath:आठ nau:नौ das:दस gyarah:ग्यारह barah:बारह
terah:तेरह chaudah:चौदह pandrah:पंद्रह solah:सोलह satrah:सत्रह atharah:अठारह unnis:उन्नीस bees:बीस tees:तीस chalis:चालीस
paintalis:पैंतालीस pachas:पचास pachpan:पचपन saath:साठ painsath:पैंसठ sattar:सत्तर pachhattar:पचहत्तर assi:अस्सी
pachasi:पचासी nabbe:नब्बे pachanve:पचानवे sau:सौ ise:इसे kaunsa:कौन-सा badalna:बदलना jaise:जैसे wala:वाला phir:फिर kar:कर
pata:पता na:न to:तो lag:लग raha:रहा isliye:इसलिए naap:नाप alag:अलग sune:सुने di:दी poori:पूरी khuli:खुली ki:की nahi:नहीं sakta:सकता`;

export const WORDS = new Map(PAIRS.split(/\s+(?=[a-z][a-z-]*:)/).map(p => {
  const i = p.indexOf(':');
  return [p.slice(0, i), p.slice(i + 1).trim()];
}));
