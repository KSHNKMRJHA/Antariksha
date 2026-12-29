#!/usr/bin/env python3
"""Build web/packs/names.json: Hindi and Hinglish names for every object, window and option that search knows.

    python tools/tara_names.py

Objects take their Hindi title from the voice pack and get a spelling in Latin letters by rule; the common ones and
all windows and options are written by hand below. Run it again after a card, a window or an option was added: it
prints what has no name yet.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "web" / "packs" / "names.json"

# by hand: what people really type
CARDS = {
    "solar/sun": "suraj, surya, sooraj, ravi, सूरज, रवि", "solar/mercury": "budh, budh grah, बुध ग्रह", "solar/venus": "shukra, shukr, shukra grah, शुक्र ग्रह, bhor ka tara, morning star, evening star, भोर का तारा, सांझ का तारा, शाम का तारा, सुबह का तारा, shaam ka tara",
    "solar/earth": "prithvi, dharti, bhoomi, धरती, हमारा ग्रह", "solar/moon": "chand, chandrama, chanda mama, चाँद, चांद, चन्द्रमा", "solar/mars": "mangal, mangal grah, lal grah, मंगल ग्रह, लाल ग्रह, red planet",
    "solar/jupiter": "brihaspati, guru, guru grah, sabse bada grah, गुरु, गुरु ग्रह, सबसे बड़ा ग्रह", "solar/saturn": "shani, shani dev, shani grah, chhalle wala grah, शनि ग्रह, छल्लों वाला ग्रह, ringed planet, planet with the rings",
    "solar/uranus": "arun, arun grah, अरुण ग्रह, यूरेनस", "solar/neptune": "varun, varun grah, वरुण ग्रह, नेपच्यून", "solar/pluto": "yam, pluto, यम", "solar/halley": "halley ka dhumketu, puchhal tara, पुच्छल तारा",
    "satellite/25544": "antariksh station, space station, अंतरिक्ष स्टेशन, आईएसएस", "star/polaris": "dhruv tara, dhruva, ध्रुव तारा", "star/sirius": "vyadh, lubdhak, sabse chamkila tara, व्याध, लुब्धक", "star/betelgeuse": "ardra, आर्द्रा",
    "star/aldebaran": "rohini, रोहिणी", "star/antares": "jyeshtha, ज्येष्ठा", "star/spica": "chitra, चित्रा", "star/arcturus": "swati, स्वाति", "star/regulus": "magha, मघा", "star/vega": "abhijit, अभिजित", "star/altair": "shravan, श्रवण",
    "star/canopus": "agastya, अगस्त्य", "star/capella": "brahmahridaya, ब्रह्महृदय", "star/pollux": "punarvasu, पुनर्वसु", "dso/m45": "krittika, saat bahane, कृत्तिका, सात बहनें", "dso/m31": "devyani, andromeda akashganga, देवयानी",
    "constellation/ursa_major": "saptarshi, saptarishi, सप्तर्षि", "constellation/orion": "mrig, kalpurush, shikari, मृग, कालपुरुष", "constellation/scorpius": "vrishchik, vrischika, वृश्चिक",
    "dso/sgr_a_star": "sagittarius a*, sagittarius a star, supermassive black hole, black hole, krishna vivar, akashganga ka kendra, ब्लैक होल, कृष्ण विवर", "dso/cygnus_x_1": "black hole, krishna vivar, ब्लैक होल",
}
PLACES = {
    "act:home": "saur mandal, solar system, grah, सौर मंडल, ग्रह", "act:explorer": "chandrama, sabhi chand, upgrah grahon ke, चंद्रमा, सभी चाँद", "act:missions": "antariksh yaan, yaan, mission, chandrayaan, अंतरिक्ष यान, मिशन, चंद्रयान",
    "act:worlds": "jagah ke naam, gaddhe, crater ke naam, जगहों के नाम, क्रेटर", "act:ground": "chand ki zameen, chand ki satah, vikram, चाँद की ज़मीन, चाँद की सतह, विक्रम", "act:models": "yaan ke model, 3d model, यान के मॉडल",
    "act:instruments": "tulna, naapna, doori, तुलना, नापना, दूरी", "win:list": "sabhi grah ki soochi, सभी संसारों की सूची",
    "act:satellites": "upgrah, satellite, prithvi ke upgrah, उपग्रह, सैटेलाइट", "act:satfilter": "upgrah khojo, desh ke satellite, bharat ke upgrah, उपग्रह खोजो, देश के उपग्रह", "win:dashboard": "upgrah talika, sabhi satellite, उपग्रह डैशबोर्ड",
    "win:maps": "prithvi ke nakshe, barish, mausam, aag, bijli, पृथ्वी के नक्शे, बारिश, मौसम, आग, बिजली", "win:feeds": "satellite ki tasveer, upgrah ki photo, उपग्रह की तस्वीरें", "live:films": "live antariksh, suraj ka video, सीधा प्रसारण, सूरज का वीडियो, sound of Jupiter, hear a planet, awaaz sunao, ग्रह की आवाज़",
    "web:sen": "station ka video, isro mausam, स्टेशन का वीडियो, इसरो मौसम", "win:constellations": "taramandal, nakshatra mandal, rashi, तारामंडल, राशि", "act:spacenow": "abhi antariksh mein, saur toofan, solar storm, aurora, अभी अंतरिक्ष में, सौर तूफ़ान, ऑरोरा",
    "tool:events": "grahan, surya grahan, chandra grahan, grahan kab hai, ग्रहण, सूर्य ग्रहण, चंद्र ग्रहण", "tool:panchang": "panchang, tithi, nakshatra, muhurat, पंचांग, तिथि, नक्षत्र", "tool:almanac": "almanac, panchang purana, पंचांग सारणी",
    "win:rise": "suryoday, suryast, chand kab niklega, suraj kab ugega, सूर्योदय, सूर्यास्त, चाँद कब निकलेगा", "uni:stars": "tare, paas ke tare, तारे, पास के तारे", "act:galaxy": "akashganga, mandakini, आकाशगंगा, मंदाकिनी",
    "uni:exoplanets": "doosre taron ke grah, exoplanet, दूसरे तारों के ग्रह", "uni:galaxies": "paas ki akashganga, पड़ोसी आकाशगंगाएँ", "uni:quasars": "door ka brahmand, quasar, दूर का ब्रह्मांड", "win:catalogues": "sabhi catalogue, सभी सूचियाँ",
    "act:journey": "brahmand ki yatra, zoom yatra, ब्रह्मांड की यात्रा", "act:light": "roshni ke saath, prakash ki gati, प्रकाश की गति, रोशनी के साथ", "act:cosmos": "brahmand ka itihas, big bang, mahavisphot, ब्रह्मांड का इतिहास, महाविस्फोट",
    "tara:ask": "tara, sahayak, tara se poochho, तारा, सहायक, तारा से पूछो", "tara:learn": "seekho, padhai, paath, prashnottari, सीखो, पढ़ाई, पाठ, प्रश्नोत्तरी", "tara:you": "aaj raat aasman mein, sujhav, aaj raat kya dikhega, आज रात आसमान में, सुझाव",
    "act:gallery": "aaj ki tasveer, nasa photo, आज की तस्वीर, नासा की तस्वीर", "act:isro": "isro ki photo, isro tasveer, इसरो की तस्वीरें", "act:deepzoom": "webb ki tasveer, hubble, nebula photo, वेब की तस्वीरें, हबल", "act:open-captures": "meri tasveer, meri photo, मेरी तस्वीरें",
    "win:downloads": "download, satellite data, डाउनलोड", "win:saved": "sahej kar rakhe drishya, saved, सहेजे हुए दृश्य", "act:record": "video banao, record karo, film, वीडियो बनाओ, रिकॉर्ड", "win:sources": "srot, data kahan se, स्रोत, डेटा कहाँ से",
}
OPTIONS = {
    "names": "naam, label, नाम", "orbits": "kaksha, kakshaen, orbit line, कक्षा, कक्षाएँ", "o-planets": "grahon ki kaksha, ग्रहों की कक्षा", "o-dwarfs": "baune grah, बौने ग्रह", "o-small": "kshudragrah aur dhumketu, क्षुद्रग्रह, धूमकेतु",
    "o-moons": "chandrama ki kaksha, चंद्रमाओं की कक्षा", "o-sat": "upgrah ki kaksha, उपग्रहों की कक्षा", "paths": "yaan ka rasta, यान का रास्ता", "p-sel": "chune grah ka rasta, चुने हुए का रास्ता", "p-win": "raste ki lambai, रास्ते की लंबाई",
    "belt": "kshudragrah patti, asteroid belt, क्षुद्रग्रह पट्टी", "trojans": "trojan, ट्रोजन", "kuiper": "kuiper patti, काइपर पट्टी", "oort": "oort badal, ऊर्ट बादल", "points": "tare aur akashganga, तारे और आकाशगंगाएँ", "gridlines": "doori ki jaali, दूरी की जाली",
    "earth": "prithvi dikhao, पृथ्वी", "clouds": "badal, prithvi ke badal, बादल", "sats": "upgrah dikhao, उपग्रह", "shade": "prithvi ki chhaya, पृथ्वी की छाया", "craft": "station 3d mein, स्टेशन 3D में", "mplace": "model ke peeche, पृष्ठभूमि", "mturn": "apne aap ghumna, अपने आप घूमना",
    "stage": "model ke neeche farsh, फ़र्श", "stars": "tare, तारे", "figures": "taramandal, constellation line, तारामंडल", "c-lines": "taramandal ki rekha, तारामंडल की रेखाएँ", "c-names": "taramandal ke naam, तारामंडल के नाम", "c-stars": "taron ke naam, तारों के नाम",
    "c-art": "taramandal ke chitra, तारामंडल के चित्र", "c-bound": "taramandal ki seema, तारामंडल की सीमाएँ", "c-zod": "sirf rashi, सिर्फ़ राशियाँ", "zodiac": "rashi chakra, राशि चक्र", "nak": "sattais nakshatra, nakshatra, 27 नक्षत्र", "meteors": "ulka varsha, tootta tara, उल्का वर्षा, टूटता तारा",
    "skymap": "aasman ki tasveer, आसमान की तस्वीर", "skybright": "aasman ki roshni, आसमान की चमक", "skytone": "aasman ka rang, आसमान का रंग", "surface": "grah kaise dikhen, ग्रह कैसे दिखें", "opacity": "paardarshita, andar dekho, पारदर्शिता", "detail": "saaf satah, साफ़ सतह", "catstyle": "taron ka roop, तारों का रूप",
    "n-style": "naam ka style, नाम की शैली", "n-size": "naam ka size, bade naam, नाम का आकार", "n-many": "kitne naam, कितने नाम", "n-sub": "naam ke neeche doori, नाम के नीचे दूरी",
    "theme": "rang, theme, रंग", "glass": "kaanch, sheesha, काँच", "clear": "kaanch kitna saaf, काँच कितना साफ़", "day": "din ka ujala, light mode, दिन का उजाला", "ui": "akshar bade karo, button ka size, अक्षर बड़े करो, बटन का आकार", "zen": "button chhupao, बटन छिपाओ", "zend": "kitni der baad chhupe, कितनी देर बाद",
    "calm": "kam halchal, animation band, chakkar, कम हलचल", "drift": "apne aap ghoome, अपने आप घूमे", "quality": "gunvatta, atak raha hai, laptop slow, hang, गुणवत्ता, अटक रहा है, fan is loud, laptop gets hot, jerky and slow, garam ho raha hai, पंखा तेज़", "exposure": "roshni, chamak, andhera, dark hai, रोशनी, चमक, अँधेरा", "moonpos": "chand ki sahi jagah, चाँद की सही जगह",
    "mwon": "akashganga 3d, आकाशगंगा 3D", "mwlevel": "akashganga ki bareeki, आकाशगंगा की बारीकी", "mwb": "akashganga ki chamak, आकाशगंगा की चमक", "lfrom": "roshni kahan se, रोशनी कहाँ से", "lspeed": "roshni ki raftaar, रोशनी की रफ़्तार",
    "vol": "awaz, aawaz, volume, आवाज़", "vvoice": "bolne ki awaz, बोलने की आवाज़", "vmusic": "sangeet, gaana, संगीत", "vfx": "dhwani prabhav, ध्वनि प्रभाव", "duck": "bolte samay sangeet kam, बोलते समय संगीत कम", "spheres": "grahon ka sangeet, ग्रहों का संगीत",
    "voice": "card padhkar sunao, bolna, पढ़कर सुनाओ, बोलना", "vauto": "apne aap bole, अपने आप बोले", "vlang": "bhasha, hindi mein bolo, awaz ki bhasha, भाषा, आवाज़ की भाषा", "vwho": "kiski awaz, किसकी आवाज़", "vtone": "awaz ka andaaz, आवाज़ का अंदाज़", "vrate": "bolne ki raftaar, बोलने की रफ़्तार", "vtry": "awaz suno, आवाज़ सुनो", "vpos": "card wapas jagah par, कार्ड वापस",
    "langui": "itihas ki bhasha, screen ki bhasha, स्क्रीन की भाषा", "langv": "kahani ki bhasha, कहानी की भाषा", "narr": "kahani suno, कहानी", "fmus": "film ka sangeet, फ़िल्म का संगीत", "cap": "subtitle, उपशीर्षक", "pace": "film ki raftaar, फ़िल्म की रफ़्तार", "pcv": "computer ki awaz, कंप्यूटर की आवाज़",
    "place": "mera shahar, meri jagah, मेरा शहर, मेरी जगह", "lat": "akshansh, अक्षांश", "lon": "deshantar, देशांतर", "solver": "sthiti kahan se, स्थिति की गणना", "pscale": "tasveer ka size, तस्वीर का आकार", "pnames": "tasveer mein naam, तस्वीर में नाम", "pmark": "nishan, watermark, निशान", "fold": "meri tasveeren, मेरी तस्वीरें",
    "sdown": "satellite download, डाउनलोड", "csv": "table mein sthiti, तालिका", "json": "program ke liye data, डेटा", "xview": "yah drishya file mein, यह दृश्य", "upd": "update karo, naya version, अपडेट", "back": "purana version, पुराना संस्करण", "files": "file jaancho, फ़ाइलें जाँचो", "tour": "madad, sikhao, मदद, सिखाओ", "keys": "keyboard, shortcut, कीबोर्ड", "about": "jaankari, hamare baare mein, जानकारी", "reset": "sab setting wapas, सब सेटिंग वापस",
    "t-learn": "tara yaad rakhe, yaad rakhna, याद रखना", "t-notes": "soochna, khabar, सूचना", "t-daily": "roz satellite update, रोज़ उपग्रह अपडेट", "t-chip": "tara kis par chale, प्रोसेसर", "t-open": "tara, sahayak, poochho, तारा, सहायक, पूछो",
}

VOWELS = dict(zip("अआइईउऊऋएऐओऔऑऍ", "a aa i ee u oo ri e ai o au o e".split()))
SIGNS = dict(zip("ािीुूृेैोौॉॅ", "aa i ee u oo ri e ai o au o e".split()))
LETTERS = dict(zip("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसहळ", "k kh g gh n ch chh j jh n t th d dh n t th d dh n p ph b bh m y r l v sh sh s h l".split()))


def latin(text: str) -> str:
    """Devanagari as people type it. The silent "a" at the end of a word is left out: शनि shani, मंगल mangal."""
    text = re.sub("(.)\u093c", lambda m: {"ज": "\u095b", "फ": "\u095e", "ड": "\u095c", "ढ": "\u095d", "क": "\u0958", "ख": "\u0959", "ग": "\u095a"}.get(m[1], m[1]), text)
    single = {"\u095b": "z", "\u095e": "f", "\u095c": "r", "\u095d": "rh", "\u0958": "q", "\u0959": "kh", "\u095a": "g"}
    words = []
    for word in text.split():
        out, i = "", 0
        while i < len(word):
            c = word[i]
            base = LETTERS.get(c) or single.get(c)
            if base:
                out += base
                after = word[i + 1] if i + 1 < len(word) else ""
                if after not in SIGNS and after != "\u094d" and after:
                    out += "a"
            else:
                out += VOWELS.get(c) or SIGNS.get(c) or {"ं": "n", "ँ": "n", "ः": "h", "\u094d": ""}.get(c, c if c.isascii() else "")
            i += 1
        words.append(out)
    return " ".join(words).strip()


def split(text: str) -> list[str]:
    return [t.strip() for t in text.split(",") if t.strip()]


def main() -> None:
    cards = json.loads((ROOT / "data/v2_cards/cards.json").read_text("utf-8"))["cards"]
    voice = json.loads((ROOT / "web/packs/voiceover/hi.json").read_text("utf-8"))["entries"]
    out = {}
    for c in cards:
        title = voice.get(c["id"], {}).get("title", "")
        names = [title, latin(title)] if re.search("[\u0900-\u097f]", title) else []
        names += split(CARDS.get(c["id"], ""))
        if names := [n for n in dict.fromkeys(names) if n and n.lower() != c["name"].lower()]:
            out[f"card:{c['id']}"] = names
        else:
            if not re.fullmatch(r"(M|NGC )\d+", c["name"]):     # catalogue numbers are the same in every language
                print("no Hindi name:", c["id"])
    out |= {f"place:{k}": split(v) for k, v in PLACES.items()} | {f"opt:{k}": split(v) for k, v in OPTIONS.items()}
    catalog = (ROOT / "web/ui/glass/catalog.js").read_text("utf-8")
    places = set(re.findall(r'run: "([^"]+)" ?[,}]', catalog.split("// Controls.")[0]))
    options = set(re.findall(r'\{ id: "([\w-]+)", n: "', catalog))
    for kind, there, ours in (("window", places, set(PLACES)), ("option", options, set(OPTIONS))):
        for k in sorted(there - ours):
            print(f"no Hindi name: {kind} {k}")
        for k in sorted(ours - there):
            print(f"named, but not in the program: {kind} {k}")
    OUT.write_text(json.dumps({"about": "Hindi and Hinglish names for search. Made by tools/tara_names.py, don't edit by hand.", "names": out}, ensure_ascii=False, indent=0), "utf-8")
    print(f"{len(out)} entries, {sum(map(len, out.values()))} names")


if __name__ == "__main__":
    main()
